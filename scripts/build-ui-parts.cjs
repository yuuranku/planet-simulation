"use strict";
// 生成 app 四个巨型文件的运行文件：creation-studio / timeline / main / map。
// 这些文件原本是单个大 IIFE（内部状态私有），按语句边界切成段文件：
//   src/ui/parts/<stem>/00-head.part.js   文件头 + IIFE 开（常驻片段）
//   src/ui/parts/<stem>/NN-body.ts        中间段（转 TS 后由 build:ts 编到
//                                          site/engine/app/parts/<stem>/NN-body.js）
//   src/ui/parts/<stem>/99-tail.part.js   IIFE 收尾（常驻片段）
// 未转 TS 的中间段还以 .part.js 形式留在 src 里（第一步拆分产物），
// 本脚本优先取构建目录的产物、缺了再取 src 里的 .part.js，拼回去与原文件一致。
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const STEMS = ["creation-studio", "timeline", "main", "map"];

for (const stem of STEMS) {
  const srcDir = path.join(root, `src/ui/parts/${stem}`);
  const builtDir = path.join(root, `site/engine/app/parts/${stem}`);
  const names = fs.readdirSync(srcDir).sort();
  const middles = [...new Set(names
    .filter(n => /^\d+-body\.(ts|part\.js)$/.test(n))
    .map(n => n.replace(/\.(ts|part\.js)$/, ".js")))].sort();
  if (!middles.length) throw new Error(`${stem}: 没有中间段文件`);
  const parts = [];
  parts.push(fs.readFileSync(path.join(srcDir, "00-head.part.js"), "utf8"));
  middles.forEach((part, idx) => {
    const built = path.join(builtDir, part);
    if (fs.existsSync(built)) {
      // esbuild 给 TS 输出加 "use strict"; 首行：后续段剥掉（中段不需要），
      // 首段保留——它在 head 的 IIFE 开括号之后，正是原文件的严格指令位置
      const text = fs.readFileSync(built, "utf8");
      parts.push(idx === 0 ? text : text.replace(/^"use strict";\n/, ""));
    } else {
      parts.push(fs.readFileSync(path.join(srcDir, part.replace(/\.js$/, ".part.js")), "utf8"));
    }
  });
  parts.push(fs.readFileSync(path.join(srcDir, "99-tail.part.js"), "utf8"));
  const text = parts.map(p => (p.endsWith("\n") ? p : p + "\n")).join("");
  const out = path.join(root, `site/engine/app/${stem}.js`);
  fs.writeFileSync(out, text, "utf8");
  if (stem === "main") require("./diagnostics-symbols.cjs").assemble(parts, middles);
  console.log(`${stem}.js: head + ${middles.length} body parts + tail`);
}
