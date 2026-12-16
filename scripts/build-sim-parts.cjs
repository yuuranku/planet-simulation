"use strict";
// 生成 sim 域巨型文件的运行文件：worker / creation / noise / climate（第一批，
// hydro/planet/render 拆好后加入）。这些文件原本是单个大 IIFE（内部状态私有），
// 按顶层函数边界切段：
//   NN-head.part.js    文件头 + IIFE 开 + 严格指令（常驻片段）
//   NN-body.ts         函数段（转 TS 后由 build:ts 编到
//                      site/engine/core/parts/<stem>/NN-body.js）
//   NN-tail.part.js    注册 + IIFE 收尾（常驻片段）
// 未转 TS 的段还以 .part.js 形式留在 src 里（拆分第一步产物），
// 本脚本优先取构建目录产物、缺了再取 src 里的 .part.js，拼回去与原文件一致。
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const STEMS = [
  { stem: "worker", builtDir: "site/engine/core/parts/worker", out: "site/engine/core/worker.js" },
  { stem: "creation", builtDir: "site/engine/core/parts/creation", out: "site/engine/core/creation.js" },
  { stem: "noise", builtDir: "site/engine/core/parts/noise", out: "site/engine/core/noise.js" },
  { stem: "climate", builtDir: "site/engine/core/parts/climate", out: "site/engine/core/climate.js" },
  { stem: "hydro", builtDir: "site/engine/core/parts/hydro", out: "site/engine/core/hydro.js" },
  { stem: "planet", builtDir: "site/engine/core/parts/planet", out: "site/engine/core/planet.js" },
  { stem: "render", builtDir: "site/engine/core/parts/render", out: "site/engine/core/render.js" },
];

for (const { stem, builtDir, out } of STEMS) {
  const srcDir = path.join(root, `src/sim/parts/${stem}`);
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
      if (names.includes(name.replace(/\.part\.js$/, ".ts"))) continue;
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
