'use strict';
// 类型安全棘轮扫描（AGENTS.md §4）：统计 src/**/*.ts 中显式 any 与抑制注释的出现次数，
// 与 scripts/type-baseline.json 按「文件 × 类别」逐项比较——只许减少，不许增加。
// 存量基线来自迁移期扫读结果（两万余处 params:any），清零靠后续按域推广逐步下调基线，禁止在本脚本里放宽。
const fs = require('node:fs');
const path = require('node:path');

// 类型类模式按行扫描；整行注释（//、* 开头）不计，避免说明文字里的 any 误报。
// 类别之间允许同一处命中多类（如 `x: any[]` 同时计入 colonAny 与 arrayAny），基线只与同一类别比对。
const TYPE_PATTERNS = {
    colonAny: /:\s*any\b/g,
    asAny: /\bas\s+any\b/g,
    genericAny: /<\s*any\s*(?=[,>|])|,\s*any\s*>/g,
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

function scanText(text) {
    const counts = {};
    for (const line of String(text).split(/\r?\n/)) {
        for (const [name, re] of Object.entries(SUPPRESS_PATTERNS)) {
            const n = countMatches(line, re);
            if (n > 0) counts[name] = (counts[name] || 0) + n;
        }
        const trimmed = line.trimStart();
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;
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

function totalsByCategory(current) {
    const totals = {};
    for (const counts of Object.values(current)) {
        for (const [category, n] of Object.entries(counts)) totals[category] = (totals[category] || 0) + n;
    }
    return totals;
}

module.exports = { TYPE_PATTERNS, SUPPRESS_PATTERNS, scanText, scanTree, compareBaseline, totalsByCategory };

if (require.main === module) {
    const args = process.argv.slice(2);
    const root = path.resolve(__dirname, '..');
    const valueOf = (flag, fallback) => {
        const i = args.indexOf(flag);
        return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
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
