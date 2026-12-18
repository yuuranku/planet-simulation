// Controlled UI for the experimental runtime: explicit grants, declared phases, text-only panels.
(function (G: typeof globalThis) {
    'use strict';
    type Json = Record<string, unknown>;
    type AppLike = { state?: Json; data?: Json };
    type PanelField = { id: string; label: string; type: 'number' | 'text' | 'select'; options?: string[]; default?: number | string };
    type Panel = { title: string; rows: { label: string; value: string }[]; actions?: { id: string; label: string }[]; fields?: PanelField[]; table?: { columns: string[]; rows: string[][] }; notice?: string };
    type Decl = { id: string; phases: string[]; permissions: string[]; stateSchema: number; file?: string; sha256?: string; bytes?: number };
    type Mod = Json & { id: string; version: string; name?: string; logic?: Decl[] };
    type Scope = typeof globalThis & {
        ModApi: {
            LIMITS: Record<string, number>;
            unpackWithFiles(bytes: Uint8Array): Promise<{ mod: Mod; files: ReadonlyMap<string, Uint8Array> }>;
        };
        ModHost: {
            useIndexedDb(): Promise<void>; packages(): Promise<Mod[]>; grant(world: Json, mod: Mod, moduleId: string, permission: string): Promise<void>;
            revoke(world: Json, mod: Mod, moduleId: string, permission: string): Promise<void>; hasGrant(world: Json, mod: Mod, moduleId: string, permission: string): Promise<boolean>;
            listGrants(world: Json, mod: Mod, moduleId: string): Promise<string[]>; revokeAll(world: Json, mod: Mod, moduleId: string): Promise<string[]>;
            installPackage(mod: Mod, files: ReadonlyMap<string, Uint8Array>): Promise<void>; uninstallPackage(mod: Mod): Promise<boolean>; run(o: { world: Json; mod: Mod; moduleId: string; phase: string; action?: string; tick?: number; view?: Json | null; inputs?: Json }): Promise<{ revision: number; dirty: string[]; output: Json; panel?: Panel }>;
            overlayOf(world: Json): { modules: Record<string, { tick: number; state: Json; digest: string; stateSchema: number; panel?: Panel }>; bindings?: { modId: string; modVersion: string; moduleId: string; digest: string }[] };
            runtimeExport(world: Json): Json; runtimeImport(world: Json, payload: unknown): Promise<{ revision: number; modules: number }>;
            bindModule(world: Json, mod: Mod, moduleId: string): Promise<void>; unbindModule(world: Json, mod: Mod, moduleId: string): Promise<void>;
            migrateModule(world: Json, fromMod: Mod, toMod: Mod, moduleId: string): Promise<{ revision: number; fromStateSchema: number; toStateSchema: number }>;
            runAuto(world: Json, phase: string, view?: Json | null): Promise<{ ran: string[]; skipped: { key: string; reason: string }[]; failed: { key: string; code: string; message: string }[]; dirty: string[] }>;
            deriveMetrics(world: Json, view?: Json | null): { modId: string; scope: string; labels: string[]; rows: { name: string; x?: number; y?: number; values: (number | null)[] }[]; error?: string }[];
            diagnose(world: Json): Promise<{ ok: boolean; issues: { code: string; module?: string; message: string }[]; summary: { revision: number; modules: number; bound: number; patches: number; registries: number } | null }>;
            backupRuntime(world: Json, label?: string): Promise<{ id: string; label: string; at: number; revision: number; digest: string; bytes: number }>;
            listBackups(world: Json): Promise<{ id: string; label: string; at: number; revision: number; digest: string; bytes: number }[]>;
            restoreBackup(world: Json, id: string): Promise<{ id: string; label: string; at: number; revision: number; digest: string; bytes: number }>;
            deleteBackup(world: Json, id: string): Promise<{ deleted: string }>;
            listEvents(world: Json): { id: string; modId: string; type: string; at: number; year?: number; subject?: string; message?: string; data?: Json }[];
            listModifiers(world: Json): { id: string; modId: string; key: string; mode: string; value: number; scope: string; scopeId?: string; fromYear?: number; untilYear?: number }[];
        };
    };
    const S = G as typeof globalThis & Scope;
    const LABELS: Record<string, string> = {
        read: '读取世界切片', write: '写入规则与实体', register: '注册资料/阶段/区域/指标', render: '显示受控面板', interact: '响应面板按钮', persist: '保存独立状态', advance: '显式推进一步',
    };
    let app: AppLike | null = null;
    let save: () => Promise<unknown> | unknown = () => undefined;
    let recompute: () => Promise<unknown> | unknown = () => undefined;
    let button: HTMLButtonElement | null = null;
    let dialog: HTMLDialogElement | null = null;
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string): HTMLElementTagNameMap[K] => {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (cls) node.className = cls;
        return node;
    };
    const message = (text: string) => { const m = dialog?.querySelector<HTMLElement>('#mrStatus'); if (m) m.textContent = text; };
    async function saveFor(world: Json) {
        if (world !== stateOf()) throw Error('当前世界已切换，无法保存原世界的操作');
        await save();
    }
    const stateOf = (): Json | null => (app && app.state ? app.state : null);
    async function ensureDialog(): Promise<HTMLDialogElement> {
        if (dialog) return dialog;
        const d = el('dialog');
        d.id = 'modRuntimeDialog';
        d.innerHTML = '<header><strong>扩展运行时（实验）</strong><button id="mrClose">关闭</button></header>' +
            '<p id="mrHelp">逻辑包默认不执行。读取、写入、注册、绘制、交互、持久化与推进一步分别授权；授权只绑定当前世界与模块摘要，不随世界导出。</p>' +
            '<p><label><button id="mrImport" type="button">导入逻辑包（schema 2 ZIP/JSON）</button></label> ' +
            '<button id="mrRecompute" type="button">应用更改并重算人文层</button> ' +
            '<button id="mrExportRt" type="button">导出运行时</button> <button id="mrImportRt" type="button">导入运行时</button></p>' +
            '<input id="mrFile" type="file" hidden accept=".zip,.json,application/zip,application/json">' +
            '<input id="mrRtFile" type="file" hidden accept=".json,application/json">' +
            '<p id="mrStatus" role="status"></p><div id="mrList"></div>';
        (document.getElementById('statusbar') ?? document.body).append(d);
        const close = d.querySelector<HTMLButtonElement>('#mrClose');
        if (close) close.onclick = () => d.close();
        const file = d.querySelector<HTMLInputElement>('#mrFile');
        d.querySelector<HTMLButtonElement>('#mrImport')!.onclick = () => file?.click();
        if (file) file.onchange = async () => {
            const f = file.files?.[0];
            file.value = '';
            if (!f) return;
            try {
                if (f.size > S.ModApi.LIMITS['MAX_ARCHIVE_BYTES']) throw Error('逻辑包超过 2 MiB');
                const unpacked = await S.ModApi.unpackWithFiles(new Uint8Array(await f.arrayBuffer()));
                if (unpacked.mod['schema'] !== 2) throw Error('这是声明式模组，请用原「模组」管理器导入');
                await S.ModHost.installPackage(unpacked.mod, unpacked.files);
                message('已安装 ' + unpacked.mod.id + '@' + unpacked.mod.version + '，尚未授予任何权限');
                await render();
            } catch (e) { message('导入失败 · ' + (e instanceof Error ? e.message : String(e))); }
        };
        d.querySelector<HTMLButtonElement>('#mrRecompute')!.onclick = async () => {
            try { message('正在重算…'); await recompute(); message('已请求重算，请等待世界生成完成后核对结果。'); }
            catch (e) { message('重算失败 · ' + (e instanceof Error ? e.message : String(e))); }
        };
        const rtFile = d.querySelector<HTMLInputElement>('#mrRtFile');
        d.querySelector<HTMLButtonElement>('#mrExportRt')!.onclick = async () => {
            const world = stateOf();
            if (!world) { message('请先打开一个世界'); return; }
            try {
                const hooks = await S.ModHost.runAuto(world, 'world.export', app?.data ?? null);
                if (hooks.ran.length) await saveFor(world);
                const payload = S.ModHost.runtimeExport(world);
                const a = el('a');
                a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
                a.download = 'planet-mod-runtime.json';
                document.body.append(a);
                try { a.click(); } finally { a.remove(); }
                setTimeout(() => URL.revokeObjectURL(a.href), 30000);
                message('已导出运行时状态（不含任何授权记录）' + (hooks.ran.length ? ' · 导出前阶段已运行 ' + hooks.ran.length + ' 个模块' : ''));
            } catch (e) { message('导出失败 · ' + (e instanceof Error ? e.message : String(e))); }
        };
        d.querySelector<HTMLButtonElement>('#mrImportRt')!.onclick = () => rtFile?.click();
        if (rtFile) rtFile.onchange = async () => {
            const f = rtFile.files?.[0];
            rtFile.value = '';
            if (!f) return;
            const world = stateOf();
            if (!world) { message('请先打开一个世界'); return; }
            try {
                if (f.size > 2 * 1024 * 1024) throw Error('运行时导出超过 2 MiB');
                let payload: unknown;
                try { payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(await f.arrayBuffer()))); }
                catch { throw Error('文件不是有效的 UTF-8 JSON'); }
                const result = await S.ModHost.runtimeImport(world, payload);
                await saveFor(world);
                message('已导入运行时状态 · 修订 ' + result.revision + ' · 模块 ' + result.modules + ' 个 · 授权不会随导入自动授予');
                await render();
            } catch (e) { message('导入运行时失败 · ' + (e instanceof Error ? e.message : String(e))); }
        };
        dialog = d;
        return d;
    }
    function panelView(panel: Panel, mod: Mod, decl: Decl, world: Json): HTMLElement {
        const box = el('section', undefined, 'mr-panel');
        const h = el('strong', panel.title);
        box.append(h);
        if (panel.notice) box.append(el('p', panel.notice));
        if (panel.table) {
            const table = el('table');
            const head = el('thead'), headRow = el('tr');
            for (const column of panel.table.columns) headRow.append(el('th', column));
            head.append(headRow);
            const body = el('tbody');
            for (const row of panel.table.rows) {
                const tr = el('tr');
                for (const cell of row) tr.append(el('td', cell));
                body.append(tr);
            }
            table.append(head, body);
            box.append(table);
        }
        for (const row of panel.rows) {
            const line = el('div');
            line.append(el('span', row.label + '：'), el('span', row.value));
            box.append(line);
        }
        const controls: { field: PanelField; input: HTMLInputElement | HTMLSelectElement }[] = [];
        for (const field of panel.fields ?? []) {
            const label = el('label', field.label + ' ');
            let input: HTMLInputElement | HTMLSelectElement;
            if (field.type === 'select') {
                const select = el('select');
                for (const option of field.options ?? []) {
                    const opt = el('option', option);
                    opt.value = option;
                    select.append(opt);
                }
                if (typeof field.default === 'string') select.value = field.default;
                input = select;
            } else {
                const text = el('input');
                text.type = field.type === 'number' ? 'number' : 'text';
                text.maxLength = 200;
                if (field.default !== undefined) text.value = String(field.default);
                input = text;
            }
            label.append(input);
            box.append(label);
            controls.push({ field, input });
        }
        for (const action of panel.actions ?? []) {
            const act = el('button', action.label);
            act.type = 'button';
            act.onclick = async () => {
                try {
                    const phase = decl.phases.find((p) => p === 'world.edit' || p === 'world.afterCreate' || p === 'tick') ?? decl.phases[0];
                    const inputs: Json = {};
                    for (const { field, input } of controls) {
                        if (field.type === 'number') {
                            const raw = input.value.trim();
                            if (raw === '') continue;
                            const num = Number(raw);
                            if (!Number.isFinite(num)) throw Error('请输入有效的数值：' + field.label);
                            inputs[field.id] = num;
                        } else {
                            inputs[field.id] = input.value;
                        }
                    }
                    await S.ModHost.run({ world, mod, moduleId: decl.id, phase, ...(phase === 'tick' ? {tick: (S.ModHost.overlayOf(world).modules[mod.id + '@' + mod.version + '#' + decl.id]?.tick ?? 0) + 1} : {}), action: action.id, inputs, view: app?.data ?? null });
                    await saveFor(world);
                    message('已执行声明动作 ' + action.label + '，修订号已增加');
                    await render();
                } catch (e) { message('动作失败 · ' + (e instanceof Error ? e.message : String(e))); }
            };
            box.append(act);
        }
        return box;
    }
    async function render(): Promise<void> {
        const d = await ensureDialog();
        const list = d.querySelector<HTMLElement>('#mrList');
        const world = stateOf();
        if (!list) return;
        list.replaceChildren();
        if (!world) { list.append(el('p', '请先创建或打开一个世界。')); return; }
        let packages: Mod[];
        try { packages = await S.ModHost.packages(); } catch (e) { list.append(el('p', '读取逻辑包失败 · ' + String(e))); return; }
        if (!packages.length) { list.append(el('p', '尚未安装逻辑包。')); return; }
        const overlay = S.ModHost.overlayOf(world);
        for (const mod of packages) {
            if (mod['schema'] !== 2) continue;
            const section = el('section');
            section.append(el('h3', (mod.name ?? mod.id) + ' · ' + mod.id + '@' + mod.version));
            const uninstall = el('button', '卸载逻辑包');
            uninstall.type = 'button';
            uninstall.title = '仅移除本地逻辑包；世界内的独立状态与授权记录保留，重新安装后可继续使用';
            uninstall.onclick = async () => {
                if (!confirm('卸载 ' + mod.id + '@' + mod.version + '？世界里的独立状态与授权记录会保留。')) return;
                try {
                    await S.ModHost.uninstallPackage(mod);
                    message('已卸载 ' + mod.id + '@' + mod.version + '；世界状态保留');
                    await render();
                } catch (e) { message('卸载失败 · ' + (e instanceof Error ? e.message : String(e))); }
            };
            section.append(uninstall);
            for (const decl of mod.logic ?? []) {
                const card = el('article');
                card.append(el('p', '模块 ' + decl.id + ' · 状态版本 ' + decl.stateSchema + ' · 字段：' + decl.phases.join(', ')));
                const perms = el('div');
                for (const p of decl.permissions) {
                    const label = el('label');
                    const cb = el('input');
                    cb.type = 'checkbox';
                    cb.checked = await S.ModHost.hasGrant(world, mod, decl.id, p);
                    cb.onchange = async () => {
                        try {
                            if (cb.checked) await S.ModHost.grant(world, mod, decl.id, p);
                            else await S.ModHost.revoke(world, mod, decl.id, p);
                            message(cb.checked ? '已授权 ' + LABELS[p] + '（仅当前世界、当前模块摘要）' : '已撤销 ' + LABELS[p]);
                        } catch (e) { cb.checked = !cb.checked; message('授权变更失败 · ' + (e instanceof Error ? e.message : String(e))); }
                    };
                    label.append(cb, document.createTextNode(' ' + (LABELS[p] ?? p) + ' '));
                    perms.append(label);
                }
                card.append(perms);
                const revokeAllButton = el('button', '撤销此模块全部授权');
                revokeAllButton.type = 'button';
                revokeAllButton.onclick = async () => {
                    try {
                        const revoked = await S.ModHost.revokeAll(world, mod, decl.id);
                        message(revoked.length ? '已撤销 ' + revoked.length + ' 项授权：' + revoked.map((p) => LABELS[p] ?? p).join('、') : '没有可撤销的授权');
                        await render();
                    } catch (e) { message('撤销授权失败 · ' + (e instanceof Error ? e.message : String(e))); }
                };
                card.append(revokeAllButton);
                const currentKey = mod.id + '@' + mod.version + '#' + decl.id;
                for (const [oldKey, oldState] of Object.entries(overlay.modules)) {
                    if (oldKey === currentKey || !oldKey.startsWith(mod.id + '@') || oldKey.slice(oldKey.lastIndexOf('#') + 1) !== decl.id) continue;
                    if (oldState.stateSchema === decl.stateSchema) continue;
                    const oldVersion = oldKey.slice(mod.id.length + 1, oldKey.lastIndexOf('#'));
                    const fromMod: Mod = {
                        schema: 2, id: mod.id, version: oldVersion, name: mod.name ?? mod.id, rules: {},
                        logic: [{ id: decl.id, file: decl.file ?? '', sha256: oldState.digest, bytes: decl.bytes ?? 0, permissions: decl.permissions, phases: decl.phases, stateSchema: oldState.stateSchema }],
                    };
                    const migrate = el('button', '从 v' + oldState.stateSchema + '（' + oldVersion + '）迁移状态');
                    migrate.type = 'button';
                    migrate.title = '需要先为本模块勾选「保存独立状态」授权；迁移失败世界不变';
                    migrate.onclick = async () => {
                        try {
                            const res = await S.ModHost.migrateModule(world, fromMod, mod, decl.id);
                            await saveFor(world);
                            message('状态已从 v' + res.fromStateSchema + ' 迁移到 v' + res.toStateSchema + '，修订 ' + res.revision);
                            await render();
                        } catch (e) { message('迁移失败 · ' + (e instanceof Error ? e.message : String(e))); }
                    };
                    card.append(migrate);
                }
                const bound = (overlay.bindings ?? []).some((b) => b.modId === mod.id && b.modVersion === mod.version && b.moduleId === decl.id);
                const bindButton = el('button', bound ? '解除世界绑定' : '为此世界绑定');
                bindButton.type = 'button';
                bindButton.title = '绑定决定该模块可在此世界被自动阶段选中；不授予任何权限';
                bindButton.onclick = async () => {
                    try {
                        if (bound) await S.ModHost.unbindModule(world, mod, decl.id);
                        else await S.ModHost.bindModule(world, mod, decl.id);
                        await saveFor(world);
                        message(bound ? '已解除世界绑定' : '已绑定到当前世界，尚未授予任何权限');
                        await render();
                    } catch (e) { message('绑定操作失败 · ' + (e instanceof Error ? e.message : String(e))); }
                };
                card.append(bindButton);
                const controls = el('p');
                const select = el('select');
                for (const phase of decl.phases) {
                    if (phase === 'state.migrate' || phase === 'event.handle') continue;
                    const opt = el('option', phase);
                    opt.value = phase;
                    select.append(opt);
                }
                const runButton = el('button', '运行所选阶段');
                runButton.type = 'button';
                runButton.disabled = !select.options.length;
                runButton.onclick = async () => {
                    try {
                        const phase = select.value;
                        const stateKey = mod.id + '@' + mod.version + '#' + decl.id;
                        const tick = phase === 'tick' ? (overlay.modules[stateKey]?.tick ?? 0) + 1 : undefined;
                        const result = await S.ModHost.run({ world, mod, moduleId: decl.id, phase, ...(tick !== undefined ? { tick } : {}), view: app?.data ?? null });
                        await saveFor(world);
                        message('已提交 · 修订 ' + result.revision + ' · 变更域 ' + (result.dirty.join('、') || '无') + (result.dirty.some((k) => ['programs', 'rules', 'libraries', 'periods', 'regions'].includes(k)) ? ' · 需要重算后生效' : ''));
                        await render();
                    } catch (e) { message('运行失败 · ' + (e instanceof Error ? e.message : String(e))); }
                };
                controls.append(select, runButton);
                card.append(controls);
                const modState = overlay.modules[mod.id + '@' + mod.version + '#' + decl.id];
                card.append(el('small', '独立状态修订：' + String(modState?.tick ?? 0) + ' 次推进 · 已授权运行不会自动推进'));
                if (modState?.panel) card.append(panelView(modState.panel, mod, decl, world));
                section.append(card);
            }
            list.append(section);
        }
        try {
            for (const block of S.ModHost.deriveMetrics(world, app?.data ?? null)) {
                const sec = el('section');
                sec.append(el('h3', '派生指标 · ' + block.modId + ' · ' + block.scope));
                if (block.error) sec.append(el('p', '暂无数据：' + block.error));
                for (const row of block.rows.slice(0, 8)) {
                    const values = block.labels.map((label, i) => label + ' ' + (row.values[i] == null ? '暂无' : String(row.values[i]))).join('；');
                    sec.append(el('p', row.name + '：' + values));
                }
                list.append(sec);
            }
        } catch { /* derived metrics are optional display */ }
        try {
            const diag = await S.ModHost.diagnose(world);
            const sec = el('section');
            sec.append(el('h3', '运行时诊断'));
            sec.append(el('p', diag.ok ? '正常 · 修订 ' + (diag.summary?.revision ?? 0) + ' · 模块 ' + (diag.summary?.modules ?? 0) + ' · 绑定 ' + (diag.summary?.bound ?? 0) : '发现 ' + diag.issues.length + ' 个问题'));
            for (const issue of diag.issues.slice(0, 12)) sec.append(el('p', issue.code + ' · ' + (issue.module ?? '') + ' · ' + issue.message));
        list.append(sec);
        } catch { /* diagnostics are optional display */ }
        try {
            const modifiers = S.ModHost.listModifiers(world);
            if (modifiers.length) {
                const sec = el('section');
                sec.append(el('h3', '运行时修正器（' + modifiers.length + ' 条）'));
                for (const m of modifiers) {
                    const target = m.scope === 'world' ? '世界' : m.scope + (m.scopeId ? ':' + m.scopeId : '');
                    const years = m.fromYear !== undefined || m.untilYear !== undefined ? ' · 年份 ' + (m.fromYear ?? '…') + '–' + (m.untilYear ?? '…') : '';
                    sec.append(el('p', m.id + ' · ' + target + ' · ' + m.key + ' ' + m.mode + ' ' + String(m.value) + years + ' · 来自 ' + m.modId));
                }
                list.append(sec);
            }
        } catch { /* modifier list is optional display */ }
        try {
            const events = S.ModHost.listEvents(world);
            if (events.length) {
                const sec = el('section');
                sec.append(el('h3', '事件时间线（最近 ' + Math.min(events.length, 12) + ' / 共 ' + events.length + ' 条）'));
                for (const ev of events.slice(-12).reverse()) {
                    const when = (ev.year !== undefined ? '第 ' + ev.year + ' 年 · ' : '') + new Date(ev.at).toLocaleString();
                    const subject = ev.subject ? ' · ' + ev.subject : '';
                    sec.append(el('p', '[' + when + '] ' + ev.type + subject + ' · ' + (ev.message ?? '') + ' · 来自 ' + ev.modId));
                }
                list.append(sec);
            }
        } catch { /* event timeline is optional display */ }
        try {
            const sec = el('section');
            sec.append(el('h3', '运行时备份与回滚'));
            const makeBtn = el('button', '备份当前运行时');
            makeBtn.type = 'button';
            makeBtn.title = '保存当前 modRuntime 快照到本机（最多保留 8 份，每份 ≤8 MB）';
            makeBtn.onclick = async () => {
                try {
                    const b = await S.ModHost.backupRuntime(world, '手动备份');
                    message('已备份 · 修订 ' + b.revision + ' · ' + Math.ceil(b.bytes / 1024) + ' KiB');
                    await render();
                } catch (e) { message('备份失败 · ' + (e instanceof Error ? e.message : String(e))); }
            };
            sec.append(makeBtn);
            const backups = await S.ModHost.listBackups(world);
            if (!backups.length) sec.append(el('p', '尚无备份。运行模块前会自动保留上一份运行时状态。'));
            for (const b of backups) {
                const line = el('p', '[' + new Date(b.at).toLocaleString() + '] ' + b.label + ' · 修订 ' + b.revision + ' · ' + Math.ceil(b.bytes / 1024) + ' KiB');
                const restoreBtn = el('button', '恢复');
                restoreBtn.type = 'button';
                restoreBtn.title = '恢复前会自动备份当前运行时（若可读取）';
                restoreBtn.onclick = async () => {
                    try {
                        const r = await S.ModHost.restoreBackup(world, b.id);
                        await saveFor(world);
                        message('已恢复「' + r.label + '」· 修订 ' + r.revision + '（恢复前状态已自动备份）· 请重新打开面板核对');
                        await render();
                    } catch (e) { message('恢复失败 · ' + (e instanceof Error ? e.message : String(e))); }
                };
                const delBtn = el('button', '删除');
                delBtn.type = 'button';
                delBtn.onclick = async () => {
                    try { await S.ModHost.deleteBackup(world, b.id); message('已删除备份 ' + b.id); await render(); }
                    catch (e) { message('删除备份失败 · ' + (e instanceof Error ? e.message : String(e))); }
                };
                line.append(' ', restoreBtn, ' ', delBtn);
                sec.append(line);
            }
            list.append(sec);
        } catch { /* backups are optional display */ }
    }
    async function open(): Promise<void> {
        const d = await ensureDialog();
        if (!d.open) { await render(); d.showModal(); }
    }
    function attach(target: AppLike, onSave?: () => Promise<unknown> | unknown, onRecompute?: () => Promise<unknown> | unknown): void {
        app = target;
        if (onSave) save = onSave;
        if (onRecompute) recompute = onRecompute;
        if (!button) {
            button = el('button', '扩展运行时', 'hbtn');
            button.id = 'modRuntimeButton';
            button.type = 'button';
            button.title = '实验：需逐项授权后才执行第三方逻辑包';
            button.onclick = () => { void open(); };
            (document.getElementById('statusbar') ?? document.body).append(button);
        }
        void S.ModHost.useIndexedDb().then(() => {
            if (button) button.disabled = false;
            const startedWorld = stateOf();
            if (!startedWorld) return;
        setTimeout(() => {
        if (stateOf() !== startedWorld) return;
        void (async () => {
        const ran: string[] = [], dirty = new Set<string>();
        // Deterministic order after a world becomes ready: human summary hook, history post-solve hook, then world hook.
        for (const phase of ['human.afterCreate', 'history.afterSolve', 'world.afterCreate']) {
            if (stateOf() !== startedWorld) return;
            const r = await S.ModHost.runAuto(startedWorld, phase, app?.data ?? null);
            for (const key of r.ran) ran.push(key + ' @' + phase);
            for (const key of r.dirty) dirty.add(key);
        }
        if (!ran.length) return;
        await saveFor(startedWorld);
        const needsRecompute = Array.from(dirty).some((k) => ['programs', 'rules', 'libraries', 'periods', 'regions', 'modifiers'].includes(k));
        message('世界就绪自动阶段已运行 ' + ran.join('、') + (needsRecompute ? ' · 请在面板确认后点击重算' : ''));
        if (button) button.title = '自动阶段已运行 ' + ran.length + ' 个模块';
        })().catch(e => { if (button) button.title = e instanceof Error ? e.message : String(e); });
        }, 0);
        }).catch(() => { if (button) button.title = '当前环境不支持扩展存储'; });
        void S.ModHost.packages().catch(() => undefined);
    }
    Object.assign(G, { ModUi: Object.freeze({ attach, open }) });
})(globalThis);
