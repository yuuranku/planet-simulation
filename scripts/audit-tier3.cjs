#!/usr/bin/env node
'use strict';

/* 第三档 A/B 只读统计脚本：
 * 1) 统计全仓及 9 个样板文件的 --noUncheckedIndexedAccess 错误分布（不改 tsconfig.json）；
 * 2) 在完整 .ts 文件（排除 parts/ 分段）统计 @typescript-eslint 类型规则风险面（零额外依赖，兼容 TS 7.0.2）；
 * 3) 调用 tsconfig.globe-check.json 统计 src/globe/ 的 checkJs 错误分布（strict: false 与 strict: true）。 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TSC_BIN = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');

const SAMPLE_FILES = [
    'src/kernels/noise-core.ts',
    'src/rust-kernel/kernel-abi.ts',
    'src/world-package.ts',
    'src/naming.ts',
    'src/viewport.ts',
    'src/native-download.ts',
    'src/life-text.ts',
    'src/life-story.ts',
    'src/coast-field.ts',
];

function walkTs(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walkTs(full, out);
        } else if (entry.name.endsWith('.ts')) {
            out.push(path.relative(ROOT, full).replace(/\\/g, '/'));
        }
    }
    return out;
}

function domainOf(relPath) {
    const segs = relPath.split('/');
    return segs.length === 2 ? '(root)' : segs[1];
}

function runTsc(args) {
    try {
        return execFileSync(process.execPath, [TSC_BIN, ...args], {
            cwd: ROOT,
            encoding: 'utf8',
            maxBuffer: 50 * 1024 * 1024,
        });
    } catch (err) {
        return (err.stdout || '') + '\n' + (err.stderr || '');
    }
}

function stripCommentsAndStrings(src) {
    return src
        .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
        .replace(/\/\/[^\n]*/g, '')
        .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''");
}

function auditNoUncheckedIndexedAccess(allTs) {
    const out = runTsc(['--noEmit', '--noUncheckedIndexedAccess']);
    const byFile = new Map();
    const byDomain = new Map();
    let total = 0;

    for (const line of out.split(/\r?\n/)) {
        const m = line.match(/^(src\/[^(:]+)\(\d+,\d+\): error TS\d+:/);
        if (!m) continue;
        total++;
        const file = m[1];
        byFile.set(file, (byFile.get(file) || 0) + 1);
        const dom = domainOf(file);
        byDomain.set(dom, (byDomain.get(dom) || 0) + 1);
    }

    const zeroFiles = allTs.filter(f => !byFile.has(f));
    const samples = {};
    for (const s of SAMPLE_FILES) {
        samples[s] = byFile.get(s) || 0;
    }

    return {
        total,
        filesWithErrors: byFile.size,
        zeroErrorFileCount: zeroFiles.length,
        geomErrors: byFile.get('src/town/geom.ts') || 0,
        byDomain: Object.fromEntries([...byDomain.entries()].sort((a, b) => b[1] - a[1])),
        samples,
    };
}

function auditEslintTypedRules(allTs) {
    const fullTs = allTs.filter(f => !f.includes('/parts/'));
    const partsTs = allTs.filter(f => f.includes('/parts/'));

    const baselinePath = path.join(ROOT, 'scripts', 'type-baseline.json');
    const baselineFiles = JSON.parse(fs.readFileSync(baselinePath, 'utf8')).files || {};

    let explicitAnyFull = 0;
    let explicitAnyParts = 0;
    const unsafeByDomain = {};
    const anyFileCountFull = { hit: 0, clean: 0 };

    for (const f of fullTs) {
        const counts = baselineFiles[f];
        const sum = counts
            ? (counts.colonAny || 0) +
              (counts.arrayAny || 0) +
              (counts.genericAny || 0) +
              (counts.asAny || 0) +
              (counts.unionAny || 0)
            : 0;
        if (sum > 0) {
            explicitAnyFull += sum;
            anyFileCountFull.hit++;
            const d = domainOf(f);
            unsafeByDomain[d] = (unsafeByDomain[d] || 0) + sum;
        } else {
            anyFileCountFull.clean++;
        }
    }
    for (const f of partsTs) {
        const counts = baselineFiles[f];
        if (!counts) continue;
        explicitAnyParts +=
            (counts.colonAny || 0) +
            (counts.arrayAny || 0) +
            (counts.genericAny || 0) +
            (counts.asAny || 0) +
            (counts.unionAny || 0);
    }

    const asyncFnByFile = new Map();
    let asyncFnCount = 0;
    const strippedByFile = new Map();

    for (const f of fullTs) {
        const code = stripCommentsAndStrings(fs.readFileSync(path.join(ROOT, f), 'utf8'));
        strippedByFile.set(f, code);
        const localAsync = new Set();
        for (const m of code.matchAll(/\basync\s+function\s+([A-Za-z_$][\w$]*)\s*\(/g)) {
            localAsync.add(m[1]);
            asyncFnCount++;
        }
        for (const m of code.matchAll(
            /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*async\s*(?:\(|[A-Za-z_$][\w$]*\s*=>)/g
        )) {
            localAsync.add(m[1]);
            asyncFnCount++;
        }
        asyncFnByFile.set(f, localAsync);
    }

    const asyncApiRe =
        /\b(?:fetch|createImageBitmap|navigator\.clipboard\.\w+|crypto\.subtle\.\w+|WebAssembly\.instantiate(?:Streaming)?)\s*\(/;

    const floating = [];
    const misused = [];
    let switchTotal = 0;
    const switchNoDefault = [];
    const switchNoDefaultByDomain = {};

    for (const f of fullTs) {
        const code = strippedByFile.get(f);
        const localAsync = asyncFnByFile.get(f);
        const lines = code.split(/\r?\n/);

        for (let idx = 0; idx < lines.length; idx++) {
            const line = lines[idx];
            const t = line.trim();
            if (!t) continue;

            if (
                /(?:addEventListener|setTimeout|setInterval|forEach|requestAnimationFrame)\s*\([^;\n]*\basync\b/.test(
                    line
                ) ||
                /\bon[a-z]+\s*=\s*async\b/.test(line)
            ) {
                misused.push(f + ':' + (idx + 1) + ': ' + t.slice(0, 100));
            }

            if (
                !/^(?:return|await|void|const|let|var|if|while|for|throw|case|export|import|async|function)\b/.test(
                    t
                ) &&
                !/\b(?:await|void)\b/.test(t) &&
                !/\.(?:then|catch|finally)\s*\(/.test(t) &&
                !/[^=!<>]=[^=]/.test(t) &&
                !/\)\s*:\s*[^?]+;/.test(t)
            ) {
                if (asyncApiRe.test(t)) {
                    floating.push(f + ':' + (idx + 1) + ': ' + t.slice(0, 100));
                } else {
                    const callM = t.match(/^([A-Za-z_$][\w$]*)\s*\(/);
                    if (callM && localAsync.has(callM[1])) {
                        floating.push(f + ':' + (idx + 1) + ': ' + t.slice(0, 100));
                    }
                }
            }
        }

        const swRe = /\bswitch\s*\(/g;
        let m;
        while ((m = swRe.exec(code)) !== null) {
            switchTotal++;
            const lineNo = code.slice(0, m.index).split('\n').length;
            const pos = code.indexOf('{', m.index);
            if (pos < 0) continue;
            let depth = 0;
            let end = pos;
            for (let i = pos; i < code.length; i++) {
                if (code[i] === '{') depth++;
                else if (code[i] === '}') {
                    depth--;
                    if (depth === 0) {
                        end = i;
                        break;
                    }
                }
            }
            const body = code.slice(pos + 1, end);
            let d = 0;
            let hasDefault = false;
            for (let i = 0; i < body.length; i++) {
                if (body[i] === '{') d++;
                else if (body[i] === '}') d--;
                else if (d === 0 && /^default\s*:/.test(body.slice(i, i + 10))) {
                    hasDefault = true;
                    break;
                }
            }
            if (!hasDefault) {
                switchNoDefault.push(f + ':' + lineNo);
                const dom = domainOf(f);
                switchNoDefaultByDomain[dom] = (switchNoDefaultByDomain[dom] || 0) + 1;
            }
        }
    }

    return {
        scope: { allTs: allTs.length, fullTs: fullTs.length, partsTs: partsTs.length },
        noFloatingPromises: { asyncFnCount, candidateCount: floating.length, samples: floating.slice(0, 10) },
        noMisusedPromises: { candidateCount: misused.length, samples: misused.slice(0, 10) },
        switchExhaustiveCheck: {
            switchTotal,
            noDefaultCount: switchNoDefault.length,
            noDefaultByDomain: switchNoDefaultByDomain,
        },
        noUnsafeAnySources: {
            explicitAnyFull,
            explicitAnyParts,
            fullTsFilesHit: anyFileCountFull.hit,
            fullTsFilesClean: anyFileCountFull.clean,
            byDomain: Object.fromEntries(Object.entries(unsafeByDomain).sort((a, b) => b[1] - a[1])),
        },
    };
}

function auditGlobeCheckJs() {
    function parse(args) {
        const out = runTsc(args);
        const byFile = {};
        const byCode = {};
        let total = 0;
        for (const line of out.split(/\r?\n/)) {
            const m = line.match(/^(src\/globe\/[^(:]+)\(\d+,\d+\): error (TS\d+):/);
            if (!m) continue;
            total++;
            byFile[m[1]] = (byFile[m[1]] || 0) + 1;
            byCode[m[2]] = (byCode[m[2]] || 0) + 1;
        }
        return { total, byFile, byCode };
    }
    return {
        strictFalse: parse(['-p', 'tsconfig.globe-check.json']),
        strictTrue: parse(['-p', 'tsconfig.globe-check.json', '--strict']),
    };
}

function main() {
    const allTs = walkTs(path.join(ROOT, 'src'));
    const report = {
        noUncheckedIndexedAccess: auditNoUncheckedIndexedAccess(allTs),
        eslintTypedRulesStaticAudit: auditEslintTypedRules(allTs),
        globeCheckJs: auditGlobeCheckJs(),
    };
    console.log(JSON.stringify(report, null, 2));
}

main();
