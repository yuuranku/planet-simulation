"use strict";
// 生成 site/engine/town/town-worker.js（城市生成 Worker 入口）。
// 历史：原文件是 62 个源码片段拍平进一个 IIFE 的打包产物。拆包第二步已全部完成：
// 每片段转成 src/town/<stem>.ts，由 build:ts 编出 site/engine/town/<stem>.js（经典脚本，
// 顶层名进全局作用域），片段源已删除（见 docs/town-worker-split.md）。
// 本脚本只生成头部 importScripts 清单：62 份按"加载期依赖"拓扑序排列
// （某片段的顶层初始化若引用另一片段的顶层名，后者必须先加载；其余引用都在函数体里，
// 任意顺序均可），worker-entry.js 必须最后（它挂 self.onmessage）。
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const outFile = path.join(root, "site/engine/town/town-worker.js");

// 62 份已转 TS 的输出（拓扑序：加载期依赖在前，worker-entry 殿后）
const convertedOutputs = [
  "landscape-art.js", "contract.js", "geom.js", "rng.js", "graph.js", "shore-streets.js",
  "shore-road-widths.js", "road-outlets.js", "city-landscape.js", "archipelago-shelf.js",
  "lowland-lakes.js", "building-traditions.js", "building-materials.js", "styles.js",
  "rural.js", "government.js", "seat-scale.js", "stronghold.js", "frontage.js", "seat-site.js",
  "wall-site.js", "inner-wall-junction.js", "lake-wall.js", "pass-layout.js", "river-crossings.js",
  "public-forms.js", "capital-courts.js", "fortify.js", "palace-lake-access.js",
  "palace-lake-gardens.js", "institution-kit.js", "sacred-kits.js", "service-kits.js",
  "seat-kits.js", "castle-grounds.js", "assemble-institutions.js", "river-frontage.js",
  "creek-spans.js", "creek-roads.js", "wharf-roads.js", "berth-clearance.js", "harbor-basin.js",
  "wharf-layout.js", "harbor-fleet.js", "harbor.js", "walled-district.js", "bridgehead-ward.js",
  "landform.js", "daughter-city.js", "natural-bridge-land.js", "climate-settlement.js",
  "capital-estate.js", "landmark-plan.js", "landmark-sections.js", "landmark-terrain.js", "skeleton.js", "fort-wards.js", "original-palace.js", "civic.js",
  "bank-housing.js", "deep-terraces.js", "reef-lanes.js", "valley-housing.js", "detail.js", "site.js", "harbor-access.js", "validate.js", "worker-entry.js",
];

// 全部已转 TS 城图模块（含顶部 3 个已转 TS 的机构/水桥模块 + 62 个转换输出）统一走当前城镇批戳（与 town-view.js BUILD 同步）。
const TOWN_STAMP = "180010";
const lines = [
  `importScripts("institution-placement.js?build=${TOWN_STAMP}", "institution-grounds.js?build=${TOWN_STAMP}", "bridge-water.js?build=${TOWN_STAMP}");`,
  'importScripts("../data/wonders.js?build=180010", "civic-prefabs.js?build=180010");',
  'importScripts("../core/noise-core.js?build=180010", "../core/ancient-uplands.js?build=180010", "tree-ground.js?build=180010", "fort-courts.js?build=180010", "region-biomes.js?build=180010", "region-naturals.js?build=180010", "region-landscape.js?build=180010", "region-texture.js?build=180010");',
];
// 每行约 10 个文件，照拓扑序分行输出（换行不改变加载顺序）。
for (let i = 0; i < convertedOutputs.length; i += 10) {
  const chunk = convertedOutputs.slice(i, i + 10);
  lines.push(`importScripts(${chunk.map((n) => `"${n}?build=${TOWN_STAMP}"`).join(", ")});`);
}

const text = lines.join("\n") + "\n";
fs.writeFileSync(outFile, text, "utf8");
console.log(`town-worker.js: header only, ${convertedOutputs.length} converted outputs`);
