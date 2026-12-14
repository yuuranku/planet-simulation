"use strict";
function roof(shape, plot, height, axis) {
  return (p) => p.roof(...plot, shape, height, axis);
}
function court(surface, plot) {
  return (p) => p.court(...plot, surface);
}
function approach(...points) {
  return (p) => {
    for (let i = 1; i < points.length; i++) p.path(...points[i - 1], ...points[i], 2.2);
  };
}
function enclosure(plot, gate = 0.5) {
  const [left, back, right, front] = plot;
  const opening = Math.min(0.1, (right - left) * 0.18);
  return (p) => {
    p.wall(left, front, left, back);
    p.wall(left, back, right, back);
    p.wall(right, back, right, front);
    if (gate - opening > left) p.wall(left, front, gate - opening, front);
    if (gate + opening < right) p.wall(gate + opening, front, right, front);
  };
}
function steps(left, right, back, front) {
  return (p) => {
    p.court(left, back, right, front, "steps");
  };
}
function kit(name, features, options = {}) {
  return { name, ...options, build(p, ctx) {
    for (const feature of features) feature(p, ctx);
  } };
}
var hall = (plot, height = 4, axis = 0) => roof("hall", plot, height, axis);
var wing = (plot, axis = 1) => roof("wing", plot, 2, axis);
var tower = (plot, height = 7) => roof("tower", plot, height);
var dome = (plot, height = 5) => roof("dome", plot, height);
var flat = (plot, axis = 0) => roof("flat", plot, 2, axis);
var arcade = (plot, axis = 1) => roof("shed", plot, 1, axis);
var stone = (plot) => court("stone", plot);
var earth = (plot) => court("earth", plot);
var garden = (plot) => court("garden", plot);
var water = (plot) => court("water", plot);
var fullEnclosure = enclosure([0.05, 0.06, 0.95, 0.96]);
var temple = [
  kit("单进月台院", [
    fullEnclosure,
    hall([0.22, 0.17, 0.78, 0.43]),
    stone([0.18, 0.46, 0.82, 0.76]),
    steps(0.37, 0.63, 0.43, 0.52),
    garden([0.12, 0.77, 0.3, 0.88]),
    garden([0.7, 0.77, 0.88, 0.88]),
    approach([0.5, 0.98], [0.5, 0.54])
  ], { aspect: "compact" }),
  kit("两进泮池轴院", [
    fullEnclosure,
    hall([0.26, 0.14, 0.74, 0.32]),
    wing([0.12, 0.34, 0.26, 0.57]),
    wing([0.74, 0.34, 0.88, 0.57]),
    stone([0.3, 0.35, 0.7, 0.56]),
    hall([0.35, 0.6, 0.65, 0.7], 2),
    water([0.34, 0.77, 0.66, 0.85]),
    approach([0.5, 0.98], [0.5, 0.92], [0.73, 0.89], [0.73, 0.58], [0.53, 0.53])
  ], { minWidth: 24, minDepth: 42, aspect: "deep" }),
  kit("礼殿与书斋并院", [
    fullEnclosure,
    hall([0.1, 0.17, 0.52, 0.4]),
    wing([0.68, 0.17, 0.87, 0.52]),
    wing([0.63, 0.61, 0.89, 0.74], 0),
    stone([0.12, 0.44, 0.51, 0.81]),
    garden([0.64, 0.41, 0.79, 0.6]),
    approach([0.5, 0.98], [0.54, 0.83], [0.31, 0.67]),
    approach([0.54, 0.83], [0.57, 0.55], [0.71, 0.54])
  ], { minWidth: 36, minDepth: 26, aspect: "wide" }),
  kit("三面两庑围院", [
    fullEnclosure,
    hall([0.28, 0.13, 0.72, 0.33]),
    wing([0.12, 0.24, 0.26, 0.81]),
    wing([0.74, 0.24, 0.88, 0.81]),
    stone([0.29, 0.35, 0.71, 0.82]),
    approach([0.5, 0.98], [0.5, 0.35])
  ], { minWidth: 28, minDepth: 30 }),
  kit("台地错层礼院", [
    fullEnclosure,
    hall([0.17, 0.12, 0.56, 0.29]),
    wing([0.67, 0.32, 0.87, 0.52], 0),
    stone([0.18, 0.3, 0.53, 0.42]),
    earth([0.34, 0.58, 0.82, 0.82]),
    steps(0.39, 0.6, 0.43, 0.58),
    approach([0.5, 0.98], [0.56, 0.75], [0.49, 0.6], [0.4, 0.33])
  ], { minWidth: 25, minDepth: 32, terrain: ["hill", "mountain", "valley"] })
];
var shrine = [
  kit("贴街单祠", [
    hall([0.18, 0.31, 0.78, 0.61], 3),
    stone([0.17, 0.62, 0.79, 0.91]),
    wing([0.11, 0.17, 0.36, 0.28], 0),
    approach([0.5, 0.98], [0.5, 0.62])
  ], { aspect: "compact" }),
  kit("戏台对殿院", [
    fullEnclosure,
    hall([0.23, 0.16, 0.77, 0.37], 3),
    wing([0.36, 0.75, 0.67, 0.88], 0),
    earth([0.19, 0.39, 0.81, 0.73]),
    approach([0.5, 0.98], [0.7, 0.93], [0.74, 0.71], [0.5, 0.44])
  ], { minWidth: 20, minDepth: 26, aspect: "deep" }),
  TownCivicGrounds.shrineCourt,
  kit("河埠登阶庙院", [
    hall([0.22, 0.14, 0.72, 0.35], 3),
    wing([0.72, 0.43, 0.88, 0.69]),
    stone([0.2, 0.39, 0.71, 0.59]),
    steps(0.28, 0.69, 0.6, 0.85),
    approach([0.56, 0.97], [0.56, 0.85], [0.47, 0.53])
  ], { minWidth: 20, minDepth: 24, terrain: ["coast", "estuary", "river", "island", "lake"] }),
  kit("社树侧置围院", [
    fullEnclosure,
    hall([0.53, 0.2, 0.85, 0.5], 3),
    garden([0.12, 0.23, 0.43, 0.68]),
    earth([0.47, 0.51, 0.84, 0.82]),
    approach([0.5, 0.98], [0.55, 0.84], [0.64, 0.52])
  ], { minWidth: 19, minDepth: 19, aspect: "wide" })
];
var buddhist = [
  kit("佛塔居前庭", [
    fullEnclosure,
    hall([0.23, 0.16, 0.77, 0.34]),
    stone([0.19, 0.37, 0.81, 0.83]),
    tower([0.4, 0.58, 0.6, 0.73], 8),
    approach([0.5, 0.98], [0.72, 0.83], [0.72, 0.47], [0.53, 0.36])
  ]),
  kit("双塔夹主轴", [
    fullEnclosure,
    hall([0.26, 0.17, 0.74, 0.35]),
    tower([0.15, 0.55, 0.29, 0.72], 8),
    tower([0.71, 0.55, 0.85, 0.72], 8),
    stone([0.33, 0.38, 0.67, 0.84]),
    wing([0.21, 0.85, 0.35, 0.91], 0),
    wing([0.65, 0.85, 0.79, 0.91], 0),
    approach([0.5, 0.98], [0.5, 0.38])
  ], { minWidth: 31, minDepth: 29 }),
  kit("主殿与塔院侧并", [
    fullEnclosure,
    hall([0.14, 0.16, 0.55, 0.42]),
    wing([0.64, 0.13, 0.87, 0.29], 0),
    tower([0.68, 0.4, 0.83, 0.56], 9),
    stone([0.15, 0.46, 0.56, 0.8]),
    garden([0.61, 0.32, 0.88, 0.75]),
    approach([0.5, 0.98], [0.5, 0.81], [0.35, 0.46]),
    approach([0.5, 0.81], [0.57, 0.75], [0.7, 0.65])
  ], { minWidth: 31, minDepth: 23, aspect: "wide" }),
  kit("山地三进串院", [
    hall([0.23, 0.1, 0.76, 0.25]),
    wing([0.58, 0.4, 0.84, 0.53], 0),
    wing([0.13, 0.67, 0.39, 0.79], 0),
    stone([0.26, 0.27, 0.57, 0.39]),
    stone([0.4, 0.57, 0.72, 0.74]),
    steps(0.35, 0.55, 0.38, 0.57),
    approach([0.51, 0.98], [0.56, 0.74], [0.45, 0.57], [0.45, 0.28])
  ], { minWidth: 23, minDepth: 41, aspect: "deep", terrain: ["hill", "mountain", "valley"] }),
  kit("回廊围中庭", [
    fullEnclosure,
    hall([0.29, 0.15, 0.71, 0.33]),
    arcade([0.15, 0.32, 0.25, 0.82]),
    arcade([0.75, 0.32, 0.85, 0.82]),
    arcade([0.25, 0.75, 0.39, 0.82], 0),
    arcade([0.61, 0.75, 0.75, 0.82], 0),
    garden([0.33, 0.44, 0.67, 0.66]),
    approach([0.5, 0.98], [0.58, 0.74], [0.7, 0.6], [0.53, 0.36])
  ], { minWidth: 30, minDepth: 29 })
];
var daoist = [
  kit("三合院单殿", [
    hall([0.2, 0.18, 0.8, 0.41]),
    wing([0.13, 0.45, 0.27, 0.76]),
    wing([0.73, 0.45, 0.87, 0.76]),
    stone([0.3, 0.44, 0.7, 0.8]),
    approach([0.5, 0.98], [0.5, 0.44])
  ], { aspect: "compact" }),
  kit("前后双殿", [
    fullEnclosure,
    hall([0.21, 0.15, 0.73, 0.32]),
    hall([0.34, 0.56, 0.74, 0.73], 3),
    garden([0.25, 0.37, 0.64, 0.52]),
    stone([0.28, 0.77, 0.81, 0.92]),
    approach([0.51, 0.98], [0.27, 0.87], [0.25, 0.56], [0.22, 0.37])
  ], { minWidth: 21, minDepth: 29, aspect: "deep" }),
  kit("主院侧接静院", [
    fullEnclosure,
    hall([0.14, 0.21, 0.58, 0.42]),
    wing([0.68, 0.13, 0.86, 0.31], 0),
    stone([0.14, 0.46, 0.58, 0.79]),
    garden([0.65, 0.35, 0.87, 0.7]),
    (p) => {
      p.wall(0.61, 0.13, 0.61, 0.75);
    },
    approach([0.5, 0.98], [0.49, 0.85], [0.36, 0.47]),
    approach([0.49, 0.85], [0.74, 0.82], [0.74, 0.74])
  ], { minWidth: 26, minDepth: 20, aspect: "wide" }),
  kit("分台串联殿院", [
    hall([0.2, 0.13, 0.59, 0.28]),
    wing([0.57, 0.49, 0.83, 0.63], 0),
    earth([0.34, 0.7, 0.84, 0.88]),
    stone([0.21, 0.29, 0.55, 0.44]),
    steps(0.33, 0.52, 0.45, 0.68),
    approach([0.53, 0.98], [0.55, 0.81], [0.42, 0.67], [0.43, 0.3])
  ], { minWidth: 21, minDepth: 32, terrain: ["hill", "mountain", "valley"] }),
  kit("崖肩折轴殿院", [
    enclosure([0.08, 0.08, 0.93, 0.94], 0.25),
    hall([0.53, 0.18, 0.86, 0.42]),
    wing([0.14, 0.2, 0.37, 0.34], 0),
    garden([0.13, 0.38, 0.36, 0.58]),
    stone([0.42, 0.47, 0.85, 0.69]),
    approach([0.25, 0.98], [0.25, 0.75], [0.63, 0.72], [0.68, 0.45])
  ], { minWidth: 27, minDepth: 22, terrain: ["hill", "mountain"] })
];
var cathedral = [
  kit("长中殿配西塔", [
    hall([0.35, 0.15, 0.65, 0.67], 5, 1),
    tower([0.4, 0.68, 0.6, 0.79], 8),
    wing([0.22, 0.28, 0.33, 0.56]),
    wing([0.67, 0.28, 0.78, 0.56]),
    stone([0.21, 0.81, 0.79, 0.92]),
    approach([0.5, 0.98], [0.5, 0.8])
  ], { aspect: "deep" }),
  kit("双塔面对前庭", [
    hall([0.32, 0.17, 0.68, 0.52], 5, 1),
    tower([0.22, 0.53, 0.4, 0.7], 9),
    tower([0.6, 0.53, 0.78, 0.7], 9),
    stone([0.19, 0.72, 0.81, 0.91]),
    approach([0.5, 0.99], [0.5, 0.55])
  ], { minWidth: 30, minDepth: 28 }),
  kit("十字翼廊", [
    hall([0.39, 0.13, 0.61, 0.73], 5, 1),
    hall([0.16, 0.38, 0.37, 0.53], 4),
    hall([0.63, 0.38, 0.85, 0.53], 4),
    tower([0.63, 0.63, 0.76, 0.76]),
    stone([0.3, 0.78, 0.69, 0.91]),
    approach([0.5, 0.99], [0.5, 0.75])
  ], { minWidth: 29, minDepth: 27 }),
  kit("侧接回廊院", [
    hall([0.2, 0.14, 0.43, 0.7], 5, 1),
    tower([0.11, 0.65, 0.19, 0.76]),
    arcade([0.52, 0.26, 0.63, 0.69]),
    arcade([0.81, 0.26, 0.9, 0.69]),
    arcade([0.64, 0.26, 0.8, 0.36], 0),
    garden([0.64, 0.37, 0.8, 0.68]),
    stone([0.18, 0.77, 0.81, 0.91]),
    approach([0.45, 0.98], [0.34, 0.83], [0.33, 0.72]),
    approach([0.34, 0.83], [0.72, 0.79], [0.72, 0.7])
  ], { minWidth: 40, minDepth: 31, aspect: "wide" }),
  kit("台地阶前广场", [
    hall([0.27, 0.14, 0.73, 0.48], 5, 1),
    tower([0.13, 0.44, 0.25, 0.6]),
    stone([0.17, 0.68, 0.83, 0.92]),
    steps(0.31, 0.69, 0.52, 0.7),
    garden([0.16, 0.17, 0.24, 0.4]),
    garden([0.76, 0.17, 0.86, 0.43]),
    approach([0.5, 0.98], [0.5, 0.5])
  ], { minWidth: 29, minDepth: 29, terrain: ["hill", "mountain", "valley"] })
];
var church = [
  kit("单殿与山墙钟架", [
    hall([0.27, 0.19, 0.73, 0.64], 3, 1),
    tower([0.28, 0.65, 0.4, 0.72], 4),
    stone([0.28, 0.74, 0.73, 0.9]),
    approach([0.52, 0.98], [0.52, 0.66])
  ], { aspect: "compact" }),
  kit("前塔短殿", [
    hall([0.23, 0.16, 0.77, 0.49], 3, 1),
    tower([0.4, 0.5, 0.6, 0.68], 6),
    earth([0.17, 0.7, 0.83, 0.93]),
    approach([0.5, 0.98], [0.5, 0.69])
  ], { minWidth: 14, minDepth: 19, aspect: "deep" }),
  kit("巷口侧塔殿", [
    hall([0.31, 0.18, 0.77, 0.65], 3, 1),
    tower([0.14, 0.49, 0.29, 0.68], 6),
    stone([0.19, 0.71, 0.81, 0.9]),
    approach([0.29, 0.98], [0.37, 0.82], [0.58, 0.69])
  ], { minWidth: 16, minDepth: 18 }),
  kit("侧接小礼拜室", [
    hall([0.2, 0.14, 0.54, 0.68], 3, 1),
    wing([0.57, 0.31, 0.82, 0.57], 0),
    stone([0.18, 0.72, 0.82, 0.9]),
    approach([0.51, 0.98], [0.48, 0.79], [0.36, 0.7]),
    approach([0.48, 0.79], [0.71, 0.72], [0.71, 0.59])
  ], { minWidth: 18, minDepth: 22, aspect: "wide" }),
  kit("墓园侧门教堂", [
    enclosure([0.07, 0.08, 0.93, 0.94], 0.74),
    hall([0.15, 0.16, 0.54, 0.61], 3, 1),
    tower([0.16, 0.63, 0.29, 0.76], 6),
    garden([0.61, 0.16, 0.89, 0.58]),
    approach([0.74, 0.98], [0.73, 0.71], [0.55, 0.69], [0.41, 0.63])
  ], { minWidth: 20, minDepth: 22 })
];
var monastery = [
  kit("单回廊中庭", [
    fullEnclosure,
    hall([0.28, 0.11, 0.72, 0.31], 3),
    arcade([0.19, 0.33, 0.28, 0.77]),
    arcade([0.72, 0.33, 0.81, 0.77]),
    garden([0.32, 0.36, 0.68, 0.68]),
    arcade([0.29, 0.75, 0.43, 0.82], 0),
    arcade([0.57, 0.75, 0.71, 0.82], 0),
    approach([0.5, 0.98], [0.5, 0.72], [0.31, 0.7], [0.31, 0.33])
  ]),
  kit("教务与生活双院", [
    fullEnclosure,
    hall([0.11, 0.12, 0.49, 0.35], 3),
    wing([0.58, 0.13, 0.86, 0.31], 0),
    arcade([0.12, 0.39, 0.21, 0.75]),
    wing([0.75, 0.37, 0.87, 0.76]),
    stone([0.24, 0.41, 0.44, 0.73]),
    garden([0.58, 0.4, 0.73, 0.73]),
    approach([0.51, 0.98], [0.51, 0.82], [0.35, 0.76], [0.34, 0.37]),
    approach([0.51, 0.82], [0.62, 0.78], [0.62, 0.72])
  ], { minWidth: 35, minDepth: 25, aspect: "wide" }),
  kit("顺坡长条串院", [
    hall([0.25, 0.11, 0.68, 0.25], 3),
    wing([0.63, 0.34, 0.85, 0.55]),
    wing([0.15, 0.64, 0.34, 0.82]),
    stone([0.32, 0.28, 0.62, 0.4]),
    garden([0.42, 0.57, 0.8, 0.79]),
    steps(0.41, 0.57, 0.42, 0.56),
    approach([0.5, 0.98], [0.44, 0.86], [0.39, 0.64], [0.46, 0.52], [0.46, 0.27])
  ], { minWidth: 24, minDepth: 38, aspect: "deep", terrain: ["hill", "mountain", "valley"] }),
  kit("教堂后接菜园", [
    fullEnclosure,
    hall([0.28, 0.46, 0.55, 0.8], 3, 1),
    tower([0.56, 0.73, 0.67, 0.83], 6),
    wing([0.71, 0.44, 0.86, 0.79]),
    garden([0.14, 0.13, 0.83, 0.38]),
    approach([0.48, 0.98], [0.69, 0.88], [0.69, 0.68], [0.61, 0.63], [0.61, 0.42], [0.58, 0.39])
  ], { minWidth: 25, minDepth: 31, aspect: "deep" }),
  kit("转角折廊贴街院", [
    enclosure([0.08, 0.07, 0.92, 0.94], 0.26),
    hall([0.53, 0.12, 0.85, 0.36], 3),
    arcade([0.22, 0.14, 0.31, 0.6]),
    arcade([0.31, 0.14, 0.49, 0.24], 0),
    garden([0.34, 0.29, 0.52, 0.56]),
    wing([0.7, 0.57, 0.86, 0.81]),
    approach([0.26, 0.98], [0.27, 0.68], [0.57, 0.62], [0.64, 0.39])
  ], { minWidth: 29, minDepth: 27 })
];
var jami = [
  kit("横向多柱厅", [
    fullEnclosure,
    flat([0.14, 0.13, 0.86, 0.4]),
    stone([0.2, 0.43, 0.8, 0.84]),
    tower([0.12, 0.63, 0.2, 0.75], 9),
    water([0.61, 0.57, 0.7, 0.65]),
    approach([0.5, 0.98], [0.5, 0.43])
  ], { aspect: "wide" }),
  kit("中央穹顶厅", [
    fullEnclosure,
    dome([0.31, 0.12, 0.69, 0.48], 6),
    flat([0.16, 0.19, 0.3, 0.41], 1),
    flat([0.7, 0.19, 0.84, 0.41], 1),
    stone([0.28, 0.51, 0.73, 0.84]),
    tower([0.8, 0.67, 0.9, 0.79], 9),
    approach([0.5, 0.98], [0.5, 0.51])
  ], { minWidth: 25, minDepth: 26, aspect: "compact" }),
  kit("围廊大庭院", [
    fullEnclosure,
    flat([0.21, 0.13, 0.79, 0.31]),
    arcade([0.13, 0.32, 0.22, 0.82]),
    arcade([0.78, 0.32, 0.87, 0.82]),
    arcade([0.23, 0.76, 0.43, 0.84], 0),
    arcade([0.57, 0.76, 0.77, 0.84], 0),
    stone([0.25, 0.34, 0.75, 0.74]),
    water([0.47, 0.52, 0.56, 0.62]),
    tower([0.25, 0.855, 0.34, 0.935], 9),
    approach([0.5, 0.98], [0.51, 0.72], [0.59, 0.68], [0.59, 0.42])
  ], { minWidth: 34, minDepth: 32 }),
  kit("到达与礼拜双院", [
    fullEnclosure,
    flat([0.22, 0.12, 0.76, 0.3]),
    stone([0.23, 0.32, 0.75, 0.49]),
    flat([0.16, 0.52, 0.37, 0.62]),
    flat([0.62, 0.52, 0.84, 0.62]),
    earth([0.24, 0.66, 0.75, 0.88]),
    tower([0.13, 0.7, 0.22, 0.81], 9),
    approach([0.5, 0.98], [0.5, 0.33])
  ], { minWidth: 29, minDepth: 42, aspect: "deep" }),
  kit("侧塔临前街广场", [
    enclosure([0.07, 0.08, 0.93, 0.94], 0.71),
    flat([0.17, 0.16, 0.7, 0.39]),
    tower([0.77, 0.44, 0.88, 0.58], 10),
    stone([0.15, 0.51, 0.74, 0.88]),
    water([0.29, 0.53, 0.41, 0.63]),
    approach([0.71, 0.98], [0.69, 0.73], [0.53, 0.55], [0.53, 0.42])
  ], { minWidth: 28, minDepth: 26 })
];
var masjid = [
  kit("贴巷礼拜室", [
    flat([0.19, 0.25, 0.81, 0.65]),
    stone([0.28, 0.68, 0.74, 0.9]),
    approach([0.5, 0.98], [0.5, 0.66])
  ], { aspect: "compact" }),
  kit("纵深窄院", [
    enclosure([0.12, 0.08, 0.89, 0.96]),
    flat([0.2, 0.16, 0.79, 0.41]),
    stone([0.22, 0.45, 0.76, 0.87]),
    water([0.28, 0.64, 0.42, 0.75]),
    approach([0.51, 0.98], [0.53, 0.43])
  ], { minWidth: 14, minDepth: 22, aspect: "deep" }),
  kit("转角侧门院", [
    enclosure([0.08, 0.08, 0.93, 0.95], 0.78),
    flat([0.13, 0.16, 0.65, 0.46]),
    tower([0.7, 0.22, 0.85, 0.37], 6),
    stone([0.17, 0.49, 0.85, 0.81]),
    approach([0.78, 0.98], [0.76, 0.75], [0.46, 0.52])
  ], { minWidth: 16, minDepth: 18 }),
  kit("单侧廊庭", [
    flat([0.2, 0.15, 0.74, 0.42]),
    arcade([0.13, 0.44, 0.29, 0.83]),
    stone([0.32, 0.46, 0.84, 0.86]),
    water([0.68, 0.65, 0.79, 0.76]),
    approach([0.57, 0.98], [0.53, 0.46])
  ], { minWidth: 17, minDepth: 18, aspect: "wide" }),
  kit("台地登阶小院", [
    dome([0.38, 0.14, 0.82, 0.45], 4),
    flat([0.16, 0.21, 0.34, 0.39]),
    stone([0.33, 0.48, 0.85, 0.65]),
    steps(0.38, 0.67, 0.65, 0.83),
    approach([0.36, 0.98], [0.51, 0.84], [0.52, 0.47])
  ], { minWidth: 17, minDepth: 22, terrain: ["hill", "mountain", "valley"] })
];
var academy = [
  kit("前讲堂后课舍", [
    fullEnclosure,
    hall([0.23, 0.55, 0.76, 0.72], 3),
    wing([0.13, 0.16, 0.38, 0.42]),
    wing([0.63, 0.16, 0.87, 0.42]),
    earth([0.25, 0.76, 0.75, 0.91]),
    approach([0.5, 0.98], [0.51, 0.76]),
    approach([0.51, 0.76], [0.8, 0.76], [0.8, 0.48], [0.51, 0.46])
  ]),
  TownCivicGrounds.academyCourts,
  kit("三面课舍围庭", [
    hall([0.26, 0.16, 0.74, 0.32], 3),
    wing([0.13, 0.32, 0.26, 0.79]),
    wing([0.74, 0.32, 0.87, 0.79]),
    garden([0.31, 0.39, 0.69, 0.73]),
    approach([0.5, 0.98], [0.53, 0.84], [0.71, 0.77], [0.71, 0.37], [0.57, 0.35])
  ], { minWidth: 24, minDepth: 25 }),
  kit("临街门厅转入内院", [
    enclosure([0.07, 0.08, 0.93, 0.95], 0.27),
    hall([0.11, 0.69, 0.4, 0.82], 2),
    hall([0.55, 0.17, 0.86, 0.44], 3),
    wing([0.15, 0.2, 0.31, 0.57]),
    stone([0.45, 0.48, 0.83, 0.74]),
    approach([0.27, 0.98], [0.29, 0.88], [0.48, 0.87], [0.59, 0.58], [0.65, 0.46])
  ], { minWidth: 23, minDepth: 24 }),
  kit("台地分级课舍", [
    hall([0.19, 0.12, 0.59, 0.29], 3),
    wing([0.64, 0.41, 0.86, 0.6], 0),
    wing([0.14, 0.66, 0.32, 0.84]),
    stone([0.24, 0.31, 0.58, 0.44]),
    steps(0.36, 0.57, 0.45, 0.7),
    approach([0.53, 0.98], [0.56, 0.79], [0.48, 0.69], [0.45, 0.31])
  ], { minWidth: 22, minDepth: 31, terrain: ["hill", "mountain", "valley"] })
];
var madrasa = [
  kit("单中庭小教室", [
    fullEnclosure,
    flat([0.23, 0.14, 0.78, 0.31]),
    flat([0.15, 0.35, 0.26, 0.78], 1),
    flat([0.74, 0.35, 0.85, 0.78], 1),
    stone([0.29, 0.37, 0.71, 0.83]),
    water([0.58, 0.51, 0.68, 0.62]),
    approach([0.5, 0.98], [0.5, 0.35])
  ]),
  kit("并列双教学院", [
    fullEnclosure,
    flat([0.13, 0.15, 0.44, 0.34]),
    flat([0.56, 0.15, 0.87, 0.34]),
    arcade([0.13, 0.34, 0.2, 0.76]),
    arcade([0.8, 0.34, 0.87, 0.76]),
    stone([0.23, 0.38, 0.44, 0.72]),
    stone([0.56, 0.38, 0.77, 0.72]),
    approach([0.5, 0.98], [0.5, 0.8], [0.34, 0.68], [0.34, 0.36]),
    approach([0.5, 0.8], [0.65, 0.68], [0.65, 0.36])
  ], { minWidth: 29, minDepth: 22, aspect: "wide" }),
  kit("沿街长院", [
    flat([0.13, 0.12, 0.42, 0.84], 1),
    flat([0.6, 0.17, 0.84, 0.35], 0),
    flat([0.65, 0.6, 0.87, 0.77], 0),
    stone([0.45, 0.38, 0.82, 0.58]),
    approach([0.56, 0.98], [0.54, 0.72], [0.54, 0.47], [0.49, 0.28])
  ], { minWidth: 21, minDepth: 23, aspect: "deep" }),
  kit("礼拜堂侧接教学院", [
    dome([0.64, 0.15, 0.88, 0.44], 4),
    flat([0.14, 0.13, 0.52, 0.32]),
    arcade([0.15, 0.35, 0.23, 0.72]),
    stone([0.25, 0.36, 0.54, 0.75]),
    approach([0.52, 0.98], [0.61, 0.8], [0.75, 0.66], [0.76, 0.46]),
    approach([0.61, 0.8], [0.41, 0.68], [0.38, 0.35])
  ], { minWidth: 24, minDepth: 24 }),
  kit("教学与住舍串院", [
    fullEnclosure,
    flat([0.22, 0.14, 0.72, 0.27]),
    flat([0.16, 0.64, 0.37, 0.84], 1),
    flat([0.63, 0.64, 0.84, 0.84], 1),
    garden([0.24, 0.31, 0.69, 0.5]),
    stone([0.39, 0.65, 0.61, 0.86]),
    arcade([0.2, 0.53, 0.43, 0.6], 0),
    arcade([0.57, 0.53, 0.8, 0.6], 0),
    approach([0.5, 0.98], [0.5, 0.64], [0.55, 0.48], [0.55, 0.3])
  ], { minWidth: 26, minDepth: 34, aspect: "deep" })
];
var faithSanctuary = [
  kit("长轴殿祭", [
    fullEnclosure,
    hall([0.23, 0.14, 0.77, 0.41], 5),
    steps(0.35, 0.65, 0.42, 0.52),
    stone([0.19, 0.53, 0.81, 0.85]),
    wing([0.12, 0.25, 0.22, 0.48]),
    wing([0.78, 0.25, 0.88, 0.48]),
    approach([0.5, 0.98], [0.5, 0.54])
  ], { aspect: "deep" }),
  kit("露天坛台", [
    enclosure([0.08, 0.06, 0.92, 0.95]),
    earth([0.15, 0.16, 0.84, 0.83]),
    stone([0.32, 0.24, 0.68, 0.55]),
    steps(0.42, 0.58, 0.56, 0.74),
    wing([0.16, 0.18, 0.28, 0.36]),
    wing([0.72, 0.18, 0.84, 0.36]),
    approach([0.5, 0.98], [0.5, 0.75])
  ], { minWidth: 17, minDepth: 17, aspect: "compact" }),
  kit("圣林围坛", [
    enclosure([0.08, 0.08, 0.92, 0.95], 0.33),
    garden([0.14, 0.18, 0.36, 0.69]),
    garden([0.69, 0.14, 0.86, 0.79]),
    stone([0.45, 0.29, 0.65, 0.5]),
    wing([0.46, 0.17, 0.63, 0.26], 0),
    approach([0.33, 0.98], [0.33, 0.81], [0.54, 0.72], [0.54, 0.51])
  ], { minWidth: 19, minDepth: 20 }),
  kit("观象台庭", [
    flat([0.33, 0.14, 0.69, 0.37]),
    dome([0.42, 0.39, 0.61, 0.54], 5),
    steps(0.32, 0.71, 0.55, 0.72),
    stone([0.25, 0.74, 0.81, 0.92]),
    tower([0.75, 0.22, 0.87, 0.37]),
    approach([0.53, 0.98], [0.54, 0.73])
  ], { minWidth: 20, minDepth: 24, terrain: ["hill", "mountain", "plateau", "plain"] }),
  TownCivicGrounds.waterCourt
];
var sacredKits = {
  temple,
  shrine,
  buddhist,
  daoist,
  cathedral,
  church,
  monastery,
  jami,
  masjid,
  academy,
  madrasa,
  "faith-sanctuary": faithSanctuary
};
