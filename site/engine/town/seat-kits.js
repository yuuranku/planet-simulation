"use strict";
var civicSeatKits = {
  yamen: [
    { name: "临街一进小署", build(p) {
      p.roof(0.18, 0.13, 0.82, 0.4, "hall", 3);
      p.roof(0.09, 0.47, 0.28, 0.76, "wing", 2, 1);
      p.court(0.28, 0.43, 0.8, 0.88, "stone");
      p.path(0.5, 0.98, 0.5, 0.42);
    } },
    { name: "前署后宅", aspect: "deep", minDepth: 28, build(p) {
      p.roof(0.22, 0.11, 0.72, 0.29, "wing", 2);
      p.roof(0.16, 0.43, 0.84, 0.6, "hall", 4);
      p.roof(0.09, 0.3, 0.22, 0.39, "shed");
      p.roof(0.77, 0.64, 0.91, 0.87, "wing", 2, 1);
      p.court(0.26, 0.3, 0.77, 0.41, "garden");
      p.court(0.22, 0.63, 0.76, 0.91, "stone");
      p.path(0.5, 0.98, 0.5, 0.61);
    } },
    { name: "左右分署双院", aspect: "wide", minWidth: 33, build(p) {
      p.roof(0.1, 0.17, 0.43, 0.36, "hall", 3);
      p.roof(0.55, 0.2, 0.9, 0.39, "hall", 3);
      p.roof(0.2, 0.51, 0.32, 0.72, "wing", 2, 1);
      p.roof(0.74, 0.55, 0.86, 0.76, "wing", 2, 1);
      p.court(0.1, 0.4, 0.41, 0.83, "stone");
      p.court(0.59, 0.43, 0.9, 0.81, "earth");
      p.path(0.5, 0.98, 0.5, 0.35);
      p.path(0.28, 0.84, 0.73, 0.84);
      p.wall(0.49, 0.11, 0.49, 0.32);
    } },
    { name: "沿侧街折进府署", minWidth: 24, minDepth: 27, build(p) {
      p.roof(0.12, 0.17, 0.64, 0.37, "hall", 4);
      p.roof(0.74, 0.15, 0.89, 0.5, "wing", 2, 1);
      p.roof(0.12, 0.61, 0.26, 0.84, "wing", 2, 1);
      p.court(0.3, 0.43, 0.78, 0.66, "stone");
      p.path(0.65, 0.97, 0.65, 0.58);
      p.path(0.65, 0.58, 0.39, 0.58);
      p.path(0.39, 0.58, 0.39, 0.38);
    } },
    { name: "坡地分台署院", terrain: ["hill", "mountain", "valley", "pass"], aspect: "deep", minDepth: 34, build(p) {
      p.roof(0.22, 0.15, 0.82, 0.32, "hall", 4);
      p.roof(0.1, 0.52, 0.34, 0.68, "wing", 2);
      p.roof(0.64, 0.63, 0.88, 0.79, "shed", 2);
      p.court(0.18, 0.35, 0.88, 0.49, "stone");
      p.court(0.2, 0.69, 0.61, 0.87, "earth");
      p.path(0.5, 0.97, 0.5, 0.33, 4);
      p.wall(0.1, 0.5, 0.45, 0.5);
      p.wall(0.55, 0.5, 0.9, 0.5);
    } }
  ],
  townhall: [
    { name: "广场边廊厅", aspect: "wide", build(p) {
      p.roof(0.14, 0.16, 0.85, 0.49, "hall", 4);
      p.roof(0.08, 0.55, 0.27, 0.75, "wing", 2);
      p.court(0.29, 0.52, 0.89, 0.93, "stone");
      p.path(0.5, 0.98, 0.5, 0.51);
    } },
    { name: "街角主厅与侧塔", aspect: "compact", minWidth: 22, build(p) {
      p.roof(0.12, 0.17, 0.6, 0.56, "hall", 4, 1);
      p.roof(0.66, 0.57, 0.86, 0.78, "tower", 5);
      p.roof(0.65, 0.22, 0.88, 0.42, "wing", 2);
      p.court(0.3, 0.6, 0.64, 0.91, "stone");
      p.path(0.5, 0.97, 0.39, 0.58);
    } },
    { name: "审议厅与办事院", minWidth: 30, build(p) {
      p.roof(0.09, 0.15, 0.42, 0.66, "hall", 4, 1);
      p.roof(0.59, 0.19, 0.88, 0.36, "wing", 3);
      p.roof(0.74, 0.44, 0.89, 0.65, "wing", 2, 1);
      p.court(0.5, 0.39, 0.72, 0.72, "lawn");
      p.path(0.56, 0.98, 0.56, 0.38);
    } },
    { name: "贯通街巷双门厅", aspect: "deep", minDepth: 29, build(p) {
      p.roof(0.14, 0.26, 0.43, 0.76, "hall", 4, 1);
      p.roof(0.61, 0.18, 0.89, 0.43, "wing", 2);
      p.roof(0.61, 0.55, 0.89, 0.81, "wing", 2);
      p.court(0.46, 0.43, 0.59, 0.69, "stone");
      p.path(0.52, 0.98, 0.52, 0.04, 5);
    } },
    { name: "高阶议事厅", terrain: ["hill", "valley"], minDepth: 26, build(p) {
      p.roof(0.18, 0.14, 0.81, 0.41, "hall", 5);
      p.roof(0.1, 0.57, 0.3, 0.74, "wing", 2);
      p.court(0.21, 0.45, 0.82, 0.56, "stone");
      p.court(0.32, 0.64, 0.86, 0.91, "earth");
      p.path(0.51, 0.98, 0.51, 0.42, 4);
      p.wall(0.12, 0.59, 0.44, 0.59);
      p.wall(0.57, 0.59, 0.88, 0.59);
    } }
  ]
};
var seatForms = {
  palace: [
    { name: "单轴前朝后寝", aspect: "deep" },
    { name: "双轴礼院与政务院", aspect: "wide", minWidth: 44 },
    { name: "层叠台地宫区", terrain: ["hill", "valley", "mountain"], minDepth: 38 },
    { name: "临水偏轴宫苑", terrain: ["river", "coast", "estuary", "lake"], minWidth: 32 },
    { name: "旧城多院相接", aspect: "compact", minWidth: 34, minDepth: 32 }
  ],
  "palace-wing": [
    { name: "单院对堂" },
    { name: "前后双院", aspect: "deep", minDepth: 27 },
    { name: "左右并院", aspect: "wide", minWidth: 26 },
    { name: "廊接折角院", minWidth: 22 },
    { name: "错台串院", terrain: ["hill", "valley", "mountain"], minDepth: 30 }
  ],
  castle: [
    { name: "紧凑主塔寨院", aspect: "compact" },
    { name: "前外院后内堡", minDepth: 26 },
    { name: "坡脊多院串联", aspect: "deep", terrain: ["hill", "mountain", "pass"], minDepth: 32 },
    { name: "台地折线串院", terrain: ["hill", "valley", "mountain"], minDepth: 29 },
    { name: "水岸偏轴双入口堡", aspect: "wide", terrain: ["river", "estuary", "coast"], minWidth: 27 }
  ]
};
var wardNames = {
  forecourt: ["直轴长庭", "两翼短廊", "横庭接殿", "二级台前庭"],
  office: ["正堂加一翼", "双翼办事院", "案牍并院", "折进署院"],
  guard: ["单侧营房", "双营夹院", "折角分营", "前值守后营舍"],
  residence: ["单院对堂", "会客与起居双院", "亲族并院", "廊接台地内廷"],
  service: ["仓廒围院", "仓厨并院", "穿行后勤院", "贴墙分段库院"],
  garden: ["对径小园", "回游林院", "侧亭水庭", "顺坡串园"]
};
var palaceWingForms = Object.fromEntries(
  Object.entries(wardNames).map(([use, names]) => ["wing-" + use, names.map((name, i) => ({
    name,
    minWidth: i ? 21 : void 0,
    minDepth: i ? 22 : void 0
  }))])
);
