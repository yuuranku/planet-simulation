'use strict';
// 类型安全棘轮扫描（AGENTS.md §4）：统计 src/**/*.ts 中显式 any 与抑制注释的出现次数，
// 与 scripts/type-baseline.json 按「文件 × 类别」逐项比较——只许减少，不许增加。
// PR 改动模式（--changed <baseRef>）再加一条：被改到的命中文件类型洞总数必须严格低于基线（碰到必须净下降）。
// 存量基线来自迁移期扫读结果（两万余处 params:any），清零靠后续按域推广逐步下调基线，禁止在本脚本里放宽。
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// 类型类模式按行扫描；整行注释（//、* 开头）不计，避免说明文字里的 any 误报。
// 类别之间允许同一处命中多类（如 `x: any[]` 同时计入 colonAny 与 arrayAny），基线只与同一类别比对。
const TYPE_PATTERNS = {
    colonAny: /:\s*any\b/g,
    asAny: /\bas\s+any\b/g,
    genericAny: /<\s*any\s*(?=[,>|])|,\s*any\s*>|<[^<>[\]()\n]*,\s*any\s*,[^<>[\]()\n]*>/g,
    arrayAny: /\bany\s*\[\]/g,
    unionAny: /\|\s*any\b|\bany\s*(?=\|)/g,
    doubleAssert: /\bas\s+unknown\s+as\b/g
};
// 抑制类模式在整行文本里找（含注释行本身就是抑制指令）。
const SUPPRESS_PATTERNS = {
    suppressIgnore: /@ts-ignore/g,
    suppressNoCheck: /@ts-nocheck/g,
    suppressExpectError: /@ts-expect-error/g,
    suppressEslint: /eslint-disable\b/g
};

function countMatches(line, re) {
    return [...line.matchAll(re)].length;
}

// 剥离单行与块注释（保留字符串字面量，简化为单/双引号与模板引号状态），避免注释内说明文字误报或行首内联注释逃逸。
function stripComments(text) {
    let out = '';
    let state = 'code'; // 'code' | 'line' | 'block' | 'sq' | 'dq' | 'tpl'
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const next = text[i + 1];
        if (state === 'line') {
            if (ch === '\n' || ch === '\r') {
                state = 'code';
                out += ch;
            }
            continue;
        }
        if (state === 'block') {
            if (ch === '*' && next === '/') {
                state = 'code';
                out += ' ';
                i++;
            } else if (ch === '\n' || ch === '\r') {
                out += ch;
            }
            continue;
        }
        if (state === 'sq' || state === 'dq' || state === 'tpl') {
            out += ch;
            if (ch === '\\' && i + 1 < text.length) {
                out += next;
                i++;
            } else if (
                (state === 'sq' && ch === "'") ||
                (state === 'dq' && ch === '"') ||
                (state === 'tpl' && ch === '`')
            ) {
                state = 'code';
            }
            continue;
        }
        if (ch === '/' && next === '/') {
            state = 'line';
            i++;
            continue;
        }
        if (ch === '/' && next === '*') {
            state = 'block';
            out += ' ';
            i++;
            continue;
        }
        if (ch === "'") state = 'sq';
        else if (ch === '"') state = 'dq';
        else if (ch === '`') state = 'tpl';
        out += ch;
    }
    return out;
}

function scanText(text) {
    const raw = String(text);
    const counts = {};
    for (const line of raw.split(/\r?\n/)) {
        for (const [name, re] of Object.entries(SUPPRESS_PATTERNS)) {
            const n = countMatches(line, re);
            if (n > 0) counts[name] = (counts[name] || 0) + n;
        }
    }
    for (const line of stripComments(raw).split(/\r?\n/)) {
        for (const [name, re] of Object.entries(TYPE_PATTERNS)) {
            const n = countMatches(line, re);
            if (n > 0) counts[name] = (counts[name] || 0) + n;
        }
    }
    return counts;
}

function scanTree(repoRoot, srcDir) {
    const files = {};
    const walk = (dir) => {
        const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
        for (const ent of entries) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) walk(full);
            else if (ent.isFile() && ent.name.endsWith('.ts')) {
                const rel = path.relative(repoRoot, full).replace(/\\/g, '/');
                const counts = scanText(fs.readFileSync(full, 'utf8'));
                if (Object.keys(counts).length > 0) files[rel] = counts;
            }
        }
    };
    walk(srcDir);
    return files;
}

function compareBaseline(current, baselineFiles) {
    const violations = [];
    for (const [file, counts] of Object.entries(current)) {
        for (const [category, count] of Object.entries(counts)) {
            const allowed = (baselineFiles[file] && baselineFiles[file][category]) || 0;
            if (count > allowed) {
                violations.push(
                    `${file}: ${category}=${count} 超过基线 ${allowed}` +
                        `（请改为具体类型或 unknown + 收窄；确属边界适配需同步更新 scripts/type-baseline.json 并在 PR 说明理由）`
                );
            }
        }
    }
    return violations;
}

function sumCounts(counts) {
    return Object.values(counts || {}).reduce((a, n) => a + n, 0);
}

// 改动文件模式：逐类不许超过基线（复用 compareBaseline 口径），且类型洞总数必须严格低于基线总数。
// baseline 总数为 0 时要求现值也为 0（由逐类比较保证）；文件已删/已清零时现值按 0 计，视为下降。
// 豁免净下降的情形：纯空白 diff（git 判定）或显式 --allow-unchanged（维护者复跑留证用）；豁免不放宽逐类上限。
function compareTouched(current, baselineFiles, touchedFiles, options) {
    const allowUnchanged = (options && options.allowUnchanged) || new Set();
    const whitespaceOnly = (options && options.whitespaceOnly) || new Set();
    const touched = [...new Set(touchedFiles || [])].filter((f) => f.endsWith('.ts'));
    const subset = {};
    for (const file of touched) subset[file] = current[file] || {};
    const violations = compareBaseline(subset, baselineFiles);
    for (const file of touched) {
        const baseTotal = sumCounts(baselineFiles[file]);
        if (baseTotal === 0) continue;
        const curTotal = sumCounts(current[file]);
        if (allowUnchanged.has(file) || whitespaceOnly.has(file)) continue;
        if (curTotal >= baseTotal) {
            violations.push(
                `${file}: 类型洞总数=${curTotal} 未严格低于基线 ${baseTotal}` +
                    `（改到了命中文件就必须净下降：把本次改动范围内的参数/返回值补具体类型，或在 PR 说明里申请豁免）`
            );
        }
    }
    return violations;
}

function gitLines(root, args) {
    const out = execFileSync('git', args, { cwd: root, encoding: 'utf8' });
    return out
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
}

// 以 merge-base 为锚比较工作区（含已提交与未提交改动）+ 未跟踪新文件，得到本次改动的 src/**/*.ts 清单。
// 纯空白改动单列出来给 compareTouched 豁免净下降要求。
function changedFiles(root, baseRef) {
    const mergeBase = execFileSync('git', ['merge-base', baseRef, 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const tracked = gitLines(root, ['diff', '--name-only', mergeBase, '--', 'src']);
    const untracked = gitLines(root, ['ls-files', '--others', '--exclude-standard', '--', 'src']);
    const untrackedSet = new Set(untracked);
    const files = [...new Set([...tracked, ...untracked])].filter((f) => f.endsWith('.ts'));
    const whitespaceOnly = new Set();
    for (const file of files) {
        if (untrackedSet.has(file)) continue;
        const r = spawnSync(
            'git',
            ['diff', '--ignore-all-space', '--ignore-blank-lines', '--quiet', mergeBase, '--', file],
            {
                cwd: root
            }
        );
        if (r.status === 0 && fs.existsSync(path.join(root, file))) whitespaceOnly.add(file);
    }
    return { files, whitespaceOnly, mergeBase };
}

function totalsByCategory(current) {
    const totals = {};
    for (const counts of Object.values(current)) {
        for (const [category, n] of Object.entries(counts)) totals[category] = (totals[category] || 0) + n;
    }
    return totals;
}

module.exports = {
    TYPE_PATTERNS,
    SUPPRESS_PATTERNS,
    scanText,
    scanTree,
    compareBaseline,
    compareTouched,
    changedFiles,
    sumCounts,
    totalsByCategory
};

if (require.main === module) {
    const args = process.argv.slice(2);
    const root = path.resolve(__dirname, '..');
    const valueOf = (flag, fallback) => {
        const i = args.indexOf(flag);
        return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
    };
    const srcDir = path.resolve(root, valueOf('--src', 'src'));
    const baselinePath = path.resolve(root, valueOf('--baseline', 'scripts/type-baseline.json'));
    const current = scanTree(root, srcDir);
    const totals = totalsByCategory(current);
    const summary = Object.entries(totals)
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
    if (args.includes('--write-baseline')) {
        const payload = {
            note: '类型安全棘轮基线：按文件×类别计数，CI 只许 <= 基线。人工下调：改好代码后运行 node scripts/check-type-safety.cjs --write-baseline 并在 PR 说明。上调基线必须在 PR 中给出边界理由。',
            files: current
        };
        fs.writeFileSync(baselinePath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
        console.log(
            `已写入 ${path.relative(root, baselinePath)}: ${Object.keys(current).length} 个文件命中, ${summary || '无命中'}`
        );
    } else if (args.includes('--changed') || args.includes('--touched-files')) {
        const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
        const allowUnchanged = new Set();
        args.forEach((a, i) => {
            if (a === '--allow-unchanged' && args[i + 1]) allowUnchanged.add(args[i + 1].replace(/\\/g, '/'));
        });
        let touched;
        let whitespaceOnly = new Set();
        let ratchetBaseline = baseline;
        if (args.includes('--changed')) {
            const changed = changedFiles(root, valueOf('--changed', 'origin/main'));
            touched = changed.files;
            whitespaceOnly = changed.whitespaceOnly;
            // 未显式指定 --baseline 时，净下降以 merge-base 的基线为锚，
            // 使同 PR 先 --write-baseline 压低基线后再跑 --changed 与 CI 均能正确比对改前基线。
            if (!args.includes('--baseline') && changed.mergeBase) {
                const relBaseline = path.relative(root, baselinePath).replace(/\\/g, '/');
                try {
                    const baseRaw = execFileSync('git', ['show', `${changed.mergeBase}:${relBaseline}`], {
                        cwd: root,
                        encoding: 'utf8',
                        stdio: ['ignore', 'pipe', 'ignore']
                    });
                    ratchetBaseline = JSON.parse(baseRaw);
                } catch {
                    // merge-base 尚无基线文件时沿用当前工作区基线
                }
            }
        } else {
            const listPath = path.resolve(root, valueOf('--touched-files', ''));
            touched = fs
                .readFileSync(listPath, 'utf8')
                .split(/\r?\n/)
                .map((s) => s.trim().replace(/\\/g, '/'))
                .filter(Boolean);
        }
        const violations = [
            ...compareTouched(current, ratchetBaseline.files || {}, touched, { allowUnchanged, whitespaceOnly }),
            ...compareBaseline(current, baseline.files || {})
        ];
        if (violations.length > 0) {
            for (const v of violations.slice(0, 50)) console.error(`FAIL ${v}`);
            if (violations.length > 50) console.error(`FAIL ...另有 ${violations.length - 50} 项未列出`);
            process.exit(1);
        }
        const dirtyTouched = touched.filter((f) => sumCounts((baseline.files || {})[f]) > 0).length;
        console.log(
            `ok: 类型棘轮(改动模式): 改动 ${touched.length} 个 .ts 文件，其中命中基线 ${dirtyTouched} 个均已净下降或属豁免`
        );
    } else {
        const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
        const violations = compareBaseline(current, baseline.files || {});
        if (violations.length > 0) {
            for (const v of violations.slice(0, 50)) console.error(`FAIL ${v}`);
            if (violations.length > 50) console.error(`FAIL ...另有 ${violations.length - 50} 项未列出`);
            process.exit(1);
        }
        console.log(`ok: 类型棘轮: ${Object.keys(current).length} 个文件命中 (${summary || '无命中'})，均不高于基线`);
    }
}
