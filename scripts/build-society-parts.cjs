"use strict";
// 生成 society 历史域两个巨型文件的运行文件：society / polity。
// 两者都是单个大 IIFE，内部各有一个几千行的 run 函数，按语句边界切段：
//   NN-head.part.js    文件头 + IIFE 开 （常驻片段）
//   NN-body.ts         函数段（转 TS 后由 build:ts 编到
//                      site/engine/core/parts/<stem>/NN-body.js）
//   NN-open.part.js    run 签名行（常驻片段）
//   NN-tail.part.js    run 结尾 return + 注册 + IIFE 收尾（常驻片段）
// 未转 TS 的段以 .part.js 形式留在 src 里（拆分第一步产物），
// 本脚本优先取构建目录产物、缺了再取 src 里的 .part.js，拼回去与原文件一致。
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const STEMS = [
  { stem: "society", builtDir: "site/engine/core/parts/society", out: "site/engine/core/society.js" },
  { stem: "polity", builtDir: "site/engine/core/history/parts/polity", out: "site/engine/core/history/polity.js" },
];

for (const { stem, builtDir, out } of STEMS) {
  const srcDir = path.join(root, `src/society/parts/${stem}`);
  const builtRoot = path.join(root, builtDir);
  const names = fs.readdirSync(srcDir).sort();
  const bodyStems = new Set(names
    .filter(n => /^\d+-body\.(ts|part\.js)$/.test(n))
    .map(n => n.replace(/\.(ts|part\.js)$/, "")));
  if (!bodyStems.size) throw new Error(`${stem}: 没有中间段文件`);
  const parts = [];
  for (const name of names) {
    if (/^\d+-body\.ts$/.test(name)) {
      const built = path.join(builtRoot, name.replace(/\.ts$/, ".js"));
      if (fs.existsSync(built)) {
        // esbuild 给 TS 输出加 "use strict"; 首行：head 已有严格指令，全部段剥掉
        parts.push(fs.readFileSync(built, "utf8").replace(/^"use strict";\n/, ""));
      } else {
        parts.push(fs.readFileSync(path.join(srcDir, name.replace(/\.ts$/, ".part.js")), "utf8"));
      }
    } else if (/^\d+-body\.part\.js$/.test(name)) {
      if (bodyStems.has(name.replace(/\.part\.js$/, "")) && names.includes(name.replace(/\.part\.js$/, ".ts"))) continue;
      parts.push(fs.readFileSync(path.join(srcDir, name), "utf8"));
    } else if (/\.part\.js$/.test(name)) {
      parts.push(fs.readFileSync(path.join(srcDir, name), "utf8"));
    }
  }
  const text = parts.map(p => (p.endsWith("\n") ? p : p + "\n")).join("");
  const outPath = path.join(root, out);
  fs.writeFileSync(outPath, text, "utf8");
  console.log(`${stem}.js: ${parts.length} fragments`);
}
