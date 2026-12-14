"use strict";
// 把 src/town-worker-parts/*.part.js 按文件名顺序拼回 site/engine/town/town-worker.js。
// 片段原本是打进一个 IIFE 的多文件源码（62 个标记部位），共用同一作用域，
// 不是独立模块：不许单独加载、不许在片段间加 import/export。改代码请改片段后跑本脚本。
// 例外（第二步）：个别叶子片段已转 TS 独立文件（见 convertedParts），由 build:ts 编出
// site/engine/town/<stem>.js 后经头部 importScripts 在 IIFE 之前加载，顶层名进全局作用域，
// IIFE 内的裸名引用照常解析；这类片段不再进拼接、源文件留在 src/town/。
// 拼接结果与拆分前的原文件逐字节一致（CRLF 行尾、尾换行都保持），CI 漂移表已含 town-worker.js。
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const partsDir = path.join(root, "src/town-worker-parts");
const outFile = path.join(root, "site/engine/town/town-worker.js");

// 已转 TS 独立文件的片段：文件名 -> 输出 js 名（按原拼接顺序加载）
const convertedParts = [
  ["01-contract.part.js", "contract.js"],
  ["02-geom.part.js", "geom.js"],
  ["03-rng.part.js", "rng.js"],
  ["04-graph.part.js", "graph.js"],
  ["05-shore-streets.part.js", "shore-streets.js"],
  ["06-shore-road-widths.part.js", "shore-road-widths.js"],
  ["07-road-outlets.part.js", "road-outlets.js"],
  ["13-building-traditions.part.js", "building-traditions.js"],
  ["14-building-materials.part.js", "building-materials.js"],
  ["17-government.part.js", "government.js"],
  ["18-seat-scale.part.js", "seat-scale.js"],
  ["19-stronghold.part.js", "stronghold.js"],
  ["20-frontage.part.js", "frontage.js"],
  ["22-wall-site.part.js", "wall-site.js"],
  ["23-inner-wall-junction.part.js", "inner-wall-junction.js"],
  ["25-pass-layout.part.js", "pass-layout.js"],
  ["26-river-crossings.part.js", "river-crossings.js"],
  ["27-public-forms.part.js", "public-forms.js"],
  ["28-capital-courts.part.js", "capital-courts.js"],
  ["32-institution-kit.part.js", "institution-kit.js"],
  ["33-sacred-kits.part.js", "sacred-kits.js"],
  ["34-service-kits.part.js", "service-kits.js"],
  ["35-seat-kits.part.js", "seat-kits.js"],
  ["38-river-frontage.part.js", "river-frontage.js"],
  ["39-creek-spans.part.js", "creek-spans.js"],
  ["42-berth-clearance.part.js", "berth-clearance.js"],
  ["43-harbor-basin.part.js", "harbor-basin.js"],
  ["44-wharf-layout.part.js", "wharf-layout.js"],
  ["45-harbor-fleet.part.js", "harbor-fleet.js"],
  ["51-climate-settlement.part.js", "climate-settlement.js"],
  ["54-fort-wards.part.js", "fort-wards.js"],
  ["55-original-palace.part.js", "original-palace.js"],
  ["57-bank-housing.part.js", "bank-housing.js"],
  ["59-harbor-access.part.js", "harbor-access.js"],
  ["60-validate.part.js", "validate.js"],
];
const convertedNames = new Set(convertedParts.map(([part]) => part));

const header = [
  'importScripts("institution-placement.js?build=170-2", "institution-grounds.js?build=170-2", "bridge-water.js?build=170-2");',
  'importScripts("../data/wonders.js?build=170-2", "civic-prefabs.js?build=170-2");',
  'importScripts("../core/ancient-uplands.js?build=170-2", "tree-ground.js?build=170-2", "fort-courts.js?build=170-2", "region-biomes.js?build=170-2", "region-naturals.js?build=170-2", "region-landscape.js?build=170-2", "region-texture.js?build=170-2");',
  `importScripts(${convertedParts.map(([, out]) => `"${out}?build=170-2"`).join(", ")});`,
  "(() => {",
  "",
].join("\n");

const parts = fs
  .readdirSync(partsDir)
  .filter((name) => name.endsWith(".part.js") && !convertedNames.has(name))
  .sort();
if (!parts.length) {
  console.error(`未找到片段：${partsDir}`);
  process.exit(1);
}
const body = parts.map((name) => fs.readFileSync(path.join(partsDir, name), "utf8")).join("");
const text = `${header}${body}})();\n`;
fs.writeFileSync(outFile, text.replace(/\n/g, "\r\n"), "utf8");
console.log(`town-worker.js: ${parts.length} parts -> ${text.length} chars`);
