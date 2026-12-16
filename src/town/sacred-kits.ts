  // 星球推演 · 城市生成器源码/src/sacred-kits.ts
declare const TownCivicGrounds: any;
interface SacredBuilder {
    roof(...args: any[]): void;
    court(...args: any[]): void;
    path(...args: any[]): void;
    wall(x1: number, y1: number, x2: number, y2: number): void;
}
type SacredPlot = [number, number, number, number];
type SacredPoint = [number, number];
type SacredFeature = (p: SacredBuilder, ctx: any) => void;
type SacredKitOptions = Record<string, any>;
interface SacredKit {
    name: string;
    [key: string]: any;
    build(p: SacredBuilder, ctx: any): void;
}

  function roof(shape: string, plot: SacredPlot, height: number, axis?: number): SacredFeature {
    return (p) => p.roof(...plot, shape, height, axis);
  }
  function court(surface: string, plot: SacredPlot): SacredFeature {
    return (p) => p.court(...plot, surface);
  }
  function approach(...points: SacredPoint[]): SacredFeature {
    return (p) => {
      for (let i = 1; i < points.length; i++) p.path(...points[i - 1], ...points[i], 2.2);
    };
  }
  function enclosure(plot: SacredPlot, gate: number = 0.5): SacredFeature {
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
  function steps(left: number, right: number, back: number, front: number): SacredFeature {
    return (p) => {
      p.court(left, back, right, front, "steps");
    };
  }
  function kit(name: string, features: SacredFeature[], options: SacredKitOptions = {}): SacredKit {
    return { name, ...options, build(p: SacredBuilder, ctx: any) {
      for (const feature of features) feature(p, ctx);
    } };
  }
  var hall = (plot: SacredPlot, height: number = 4, axis: number = 0) => roof("hall", plot, height, axis);
  var wing = (plot: SacredPlot, axis: number = 1) => roof("wing", plot, 2, axis);
  var tower = (plot: SacredPlot, height: number = 7) => roof("tower", plot, height);
  var dome = (plot: SacredPlot, height: number = 5) => roof("dome", plot, height);
  var flat = (plot: SacredPlot, axis: number = 0) => roof("flat", plot, 2, axis);
  var arcade = (plot: SacredPlot, axis: number = 1) => roof("shed", plot, 1, axis);
  var stone = (plot: SacredPlot) => court("stone", plot);
  var earth = (plot: SacredPlot) => court("earth", plot);
  var garden = (plot: SacredPlot) => court("garden", plot);
  var water = (plot: SacredPlot) => court("water", plot);
  var fullEnclosure = enclosure([0.05, 0.06, 0.95, 0.96]);
  var temple = [
    kit("\u5355\u8FDB\u6708\u53F0\u9662", [
      fullEnclosure,
      hall([0.22, 0.17, 0.78, 0.43]),
      stone([0.18, 0.46, 0.82, 0.76]),
      steps(0.37, 0.63, 0.43, 0.52),
      garden([0.12, 0.77, 0.3, 0.88]),
      garden([0.7, 0.77, 0.88, 0.88]),
      approach([0.5, 0.98], [0.5, 0.54])
    ], { aspect: "compact" }),
    kit("\u4E24\u8FDB\u6CEE\u6C60\u8F74\u9662", [
      fullEnclosure,
      hall([0.26, 0.14, 0.74, 0.32]),
      wing([0.12, 0.34, 0.26, 0.57]),
      wing([0.74, 0.34, 0.88, 0.57]),
      stone([0.3, 0.35, 0.7, 0.56]),
      hall([0.35, 0.6, 0.65, 0.7], 2),
      water([0.34, 0.77, 0.66, 0.85]),
      approach([0.5, 0.98], [0.5, 0.92], [0.73, 0.89], [0.73, 0.58], [0.53, 0.53])
    ], { minWidth: 24, minDepth: 42, aspect: "deep" }),
    kit("\u793C\u6BBF\u4E0E\u4E66\u658B\u5E76\u9662", [
      fullEnclosure,
      hall([0.1, 0.17, 0.52, 0.4]),
      wing([0.68, 0.17, 0.87, 0.52]),
      wing([0.63, 0.61, 0.89, 0.74], 0),
      stone([0.12, 0.44, 0.51, 0.81]),
      garden([0.64, 0.41, 0.79, 0.6]),
      approach([0.5, 0.98], [0.54, 0.83], [0.31, 0.67]),
      approach([0.54, 0.83], [0.57, 0.55], [0.71, 0.54])
    ], { minWidth: 36, minDepth: 26, aspect: "wide" }),
    kit("\u4E09\u9762\u4E24\u5E91\u56F4\u9662", [
      fullEnclosure,
      hall([0.28, 0.13, 0.72, 0.33]),
      wing([0.12, 0.24, 0.26, 0.81]),
      wing([0.74, 0.24, 0.88, 0.81]),
      stone([0.29, 0.35, 0.71, 0.82]),
      approach([0.5, 0.98], [0.5, 0.35])
    ], { minWidth: 28, minDepth: 30 }),
    kit("\u53F0\u5730\u9519\u5C42\u793C\u9662", [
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
    kit("\u8D34\u8857\u5355\u7960", [
      hall([0.18, 0.31, 0.78, 0.61], 3),
      stone([0.17, 0.62, 0.79, 0.91]),
      wing([0.11, 0.17, 0.36, 0.28], 0),
      approach([0.5, 0.98], [0.5, 0.62])
    ], { aspect: "compact" }),
    kit("\u620F\u53F0\u5BF9\u6BBF\u9662", [
      fullEnclosure,
      hall([0.23, 0.16, 0.77, 0.37], 3),
      wing([0.36, 0.75, 0.67, 0.88], 0),
      earth([0.19, 0.39, 0.81, 0.73]),
      approach([0.5, 0.98], [0.7, 0.93], [0.74, 0.71], [0.5, 0.44])
    ], { minWidth: 20, minDepth: 26, aspect: "deep" }),
    TownCivicGrounds.shrineCourt,
    kit("\u6CB3\u57E0\u767B\u9636\u5E99\u9662", [
      hall([0.22, 0.14, 0.72, 0.35], 3),
      wing([0.72, 0.43, 0.88, 0.69]),
      stone([0.2, 0.39, 0.71, 0.59]),
      steps(0.28, 0.69, 0.6, 0.85),
      approach([0.56, 0.97], [0.56, 0.85], [0.47, 0.53])
    ], { minWidth: 20, minDepth: 24, terrain: ["coast", "estuary", "river", "island", "lake"] }),
    kit("\u793E\u6811\u4FA7\u7F6E\u56F4\u9662", [
      fullEnclosure,
      hall([0.53, 0.2, 0.85, 0.5], 3),
      garden([0.12, 0.23, 0.43, 0.68]),
      earth([0.47, 0.51, 0.84, 0.82]),
      approach([0.5, 0.98], [0.55, 0.84], [0.64, 0.52])
    ], { minWidth: 19, minDepth: 19, aspect: "wide" })
  ];
  var buddhist = [
    kit("\u4F5B\u5854\u5C45\u524D\u5EAD", [
      fullEnclosure,
      hall([0.23, 0.16, 0.77, 0.34]),
      stone([0.19, 0.37, 0.81, 0.83]),
      tower([0.4, 0.58, 0.6, 0.73], 8),
      approach([0.5, 0.98], [0.72, 0.83], [0.72, 0.47], [0.53, 0.36])
    ]),
    kit("\u53CC\u5854\u5939\u4E3B\u8F74", [
      fullEnclosure,
      hall([0.26, 0.17, 0.74, 0.35]),
      tower([0.15, 0.55, 0.29, 0.72], 8),
      tower([0.71, 0.55, 0.85, 0.72], 8),
      stone([0.33, 0.38, 0.67, 0.84]),
      wing([0.21, 0.85, 0.35, 0.91], 0),
      wing([0.65, 0.85, 0.79, 0.91], 0),
      approach([0.5, 0.98], [0.5, 0.38])
    ], { minWidth: 31, minDepth: 29 }),
    kit("\u4E3B\u6BBF\u4E0E\u5854\u9662\u4FA7\u5E76", [
      fullEnclosure,
      hall([0.14, 0.16, 0.55, 0.42]),
      wing([0.64, 0.13, 0.87, 0.29], 0),
      tower([0.68, 0.4, 0.83, 0.56], 9),
      stone([0.15, 0.46, 0.56, 0.8]),
      garden([0.61, 0.32, 0.88, 0.75]),
      approach([0.5, 0.98], [0.5, 0.81], [0.35, 0.46]),
      approach([0.5, 0.81], [0.57, 0.75], [0.7, 0.65])
    ], { minWidth: 31, minDepth: 23, aspect: "wide" }),
    kit("\u5C71\u5730\u4E09\u8FDB\u4E32\u9662", [
      hall([0.23, 0.1, 0.76, 0.25]),
      wing([0.58, 0.4, 0.84, 0.53], 0),
      wing([0.13, 0.67, 0.39, 0.79], 0),
      stone([0.26, 0.27, 0.57, 0.39]),
      stone([0.4, 0.57, 0.72, 0.74]),
      steps(0.35, 0.55, 0.38, 0.57),
      approach([0.51, 0.98], [0.56, 0.74], [0.45, 0.57], [0.45, 0.28])
    ], { minWidth: 23, minDepth: 41, aspect: "deep", terrain: ["hill", "mountain", "valley"] }),
    kit("\u56DE\u5ECA\u56F4\u4E2D\u5EAD", [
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
    kit("\u4E09\u5408\u9662\u5355\u6BBF", [
      hall([0.2, 0.18, 0.8, 0.41]),
      wing([0.13, 0.45, 0.27, 0.76]),
      wing([0.73, 0.45, 0.87, 0.76]),
      stone([0.3, 0.44, 0.7, 0.8]),
      approach([0.5, 0.98], [0.5, 0.44])
    ], { aspect: "compact" }),
    kit("\u524D\u540E\u53CC\u6BBF", [
      fullEnclosure,
      hall([0.21, 0.15, 0.73, 0.32]),
      hall([0.34, 0.56, 0.74, 0.73], 3),
      garden([0.25, 0.37, 0.64, 0.52]),
      stone([0.28, 0.77, 0.81, 0.92]),
      approach([0.51, 0.98], [0.27, 0.87], [0.25, 0.56], [0.22, 0.37])
    ], { minWidth: 21, minDepth: 29, aspect: "deep" }),
    kit("\u4E3B\u9662\u4FA7\u63A5\u9759\u9662", [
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
    kit("\u5206\u53F0\u4E32\u8054\u6BBF\u9662", [
      hall([0.2, 0.13, 0.59, 0.28]),
      wing([0.57, 0.49, 0.83, 0.63], 0),
      earth([0.34, 0.7, 0.84, 0.88]),
      stone([0.21, 0.29, 0.55, 0.44]),
      steps(0.33, 0.52, 0.45, 0.68),
      approach([0.53, 0.98], [0.55, 0.81], [0.42, 0.67], [0.43, 0.3])
    ], { minWidth: 21, minDepth: 32, terrain: ["hill", "mountain", "valley"] }),
    kit("\u5D16\u80A9\u6298\u8F74\u6BBF\u9662", [
      enclosure([0.08, 0.08, 0.93, 0.94], 0.25),
      hall([0.53, 0.18, 0.86, 0.42]),
      wing([0.14, 0.2, 0.37, 0.34], 0),
      garden([0.13, 0.38, 0.36, 0.58]),
      stone([0.42, 0.47, 0.85, 0.69]),
      approach([0.25, 0.98], [0.25, 0.75], [0.63, 0.72], [0.68, 0.45])
    ], { minWidth: 27, minDepth: 22, terrain: ["hill", "mountain"] })
  ];
  var cathedral = [
    kit("\u957F\u4E2D\u6BBF\u914D\u897F\u5854", [
      hall([0.35, 0.15, 0.65, 0.67], 5, 1),
      tower([0.4, 0.68, 0.6, 0.79], 8),
      wing([0.22, 0.28, 0.33, 0.56]),
      wing([0.67, 0.28, 0.78, 0.56]),
      stone([0.21, 0.81, 0.79, 0.92]),
      approach([0.5, 0.98], [0.5, 0.8])
    ], { aspect: "deep" }),
    kit("\u53CC\u5854\u9762\u5BF9\u524D\u5EAD", [
      hall([0.32, 0.17, 0.68, 0.52], 5, 1),
      tower([0.22, 0.53, 0.4, 0.7], 9),
      tower([0.6, 0.53, 0.78, 0.7], 9),
      stone([0.19, 0.72, 0.81, 0.91]),
      approach([0.5, 0.99], [0.5, 0.55])
    ], { minWidth: 30, minDepth: 28 }),
    kit("\u5341\u5B57\u7FFC\u5ECA", [
      hall([0.39, 0.13, 0.61, 0.73], 5, 1),
      hall([0.16, 0.38, 0.37, 0.53], 4),
      hall([0.63, 0.38, 0.85, 0.53], 4),
      tower([0.63, 0.63, 0.76, 0.76]),
      stone([0.3, 0.78, 0.69, 0.91]),
      approach([0.5, 0.99], [0.5, 0.75])
    ], { minWidth: 29, minDepth: 27 }),
    kit("\u4FA7\u63A5\u56DE\u5ECA\u9662", [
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
    kit("\u53F0\u5730\u9636\u524D\u5E7F\u573A", [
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
    kit("\u5355\u6BBF\u4E0E\u5C71\u5899\u949F\u67B6", [
      hall([0.27, 0.19, 0.73, 0.64], 3, 1),
      tower([0.28, 0.65, 0.4, 0.72], 4),
      stone([0.28, 0.74, 0.73, 0.9]),
      approach([0.52, 0.98], [0.52, 0.66])
    ], { aspect: "compact" }),
    kit("\u524D\u5854\u77ED\u6BBF", [
      hall([0.23, 0.16, 0.77, 0.49], 3, 1),
      tower([0.4, 0.5, 0.6, 0.68], 6),
      earth([0.17, 0.7, 0.83, 0.93]),
      approach([0.5, 0.98], [0.5, 0.69])
    ], { minWidth: 14, minDepth: 19, aspect: "deep" }),
    kit("\u5DF7\u53E3\u4FA7\u5854\u6BBF", [
      hall([0.31, 0.18, 0.77, 0.65], 3, 1),
      tower([0.14, 0.49, 0.29, 0.68], 6),
      stone([0.19, 0.71, 0.81, 0.9]),
      approach([0.29, 0.98], [0.37, 0.82], [0.58, 0.69])
    ], { minWidth: 16, minDepth: 18 }),
    kit("\u4FA7\u63A5\u5C0F\u793C\u62DC\u5BA4", [
      hall([0.2, 0.14, 0.54, 0.68], 3, 1),
      wing([0.57, 0.31, 0.82, 0.57], 0),
      stone([0.18, 0.72, 0.82, 0.9]),
      approach([0.51, 0.98], [0.48, 0.79], [0.36, 0.7]),
      approach([0.48, 0.79], [0.71, 0.72], [0.71, 0.59])
    ], { minWidth: 18, minDepth: 22, aspect: "wide" }),
    kit("\u5893\u56ED\u4FA7\u95E8\u6559\u5802", [
      enclosure([0.07, 0.08, 0.93, 0.94], 0.74),
      hall([0.15, 0.16, 0.54, 0.61], 3, 1),
      tower([0.16, 0.63, 0.29, 0.76], 6),
      garden([0.61, 0.16, 0.89, 0.58]),
      approach([0.74, 0.98], [0.73, 0.71], [0.55, 0.69], [0.41, 0.63])
    ], { minWidth: 20, minDepth: 22 })
  ];
  var monastery = [
    kit("\u5355\u56DE\u5ECA\u4E2D\u5EAD", [
      fullEnclosure,
      hall([0.28, 0.11, 0.72, 0.31], 3),
      arcade([0.19, 0.33, 0.28, 0.77]),
      arcade([0.72, 0.33, 0.81, 0.77]),
      garden([0.32, 0.36, 0.68, 0.68]),
      arcade([0.29, 0.75, 0.43, 0.82], 0),
      arcade([0.57, 0.75, 0.71, 0.82], 0),
      approach([0.5, 0.98], [0.5, 0.72], [0.31, 0.7], [0.31, 0.33])
    ]),
    kit("\u6559\u52A1\u4E0E\u751F\u6D3B\u53CC\u9662", [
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
    kit("\u987A\u5761\u957F\u6761\u4E32\u9662", [
      hall([0.25, 0.11, 0.68, 0.25], 3),
      wing([0.63, 0.34, 0.85, 0.55]),
      wing([0.15, 0.64, 0.34, 0.82]),
      stone([0.32, 0.28, 0.62, 0.4]),
      garden([0.42, 0.57, 0.8, 0.79]),
      steps(0.41, 0.57, 0.42, 0.56),
      approach([0.5, 0.98], [0.44, 0.86], [0.39, 0.64], [0.46, 0.52], [0.46, 0.27])
    ], { minWidth: 24, minDepth: 38, aspect: "deep", terrain: ["hill", "mountain", "valley"] }),
    kit("\u6559\u5802\u540E\u63A5\u83DC\u56ED", [
      fullEnclosure,
      hall([0.28, 0.46, 0.55, 0.8], 3, 1),
      tower([0.56, 0.73, 0.67, 0.83], 6),
      wing([0.71, 0.44, 0.86, 0.79]),
      garden([0.14, 0.13, 0.83, 0.38]),
      approach([0.48, 0.98], [0.69, 0.88], [0.69, 0.68], [0.61, 0.63], [0.61, 0.42], [0.58, 0.39])
    ], { minWidth: 25, minDepth: 31, aspect: "deep" }),
    kit("\u8F6C\u89D2\u6298\u5ECA\u8D34\u8857\u9662", [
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
    kit("\u6A2A\u5411\u591A\u67F1\u5385", [
      fullEnclosure,
      flat([0.14, 0.13, 0.86, 0.4]),
      stone([0.2, 0.43, 0.8, 0.84]),
      tower([0.12, 0.63, 0.2, 0.75], 9),
      water([0.61, 0.57, 0.7, 0.65]),
      approach([0.5, 0.98], [0.5, 0.43])
    ], { aspect: "wide" }),
    kit("\u4E2D\u592E\u7A79\u9876\u5385", [
      fullEnclosure,
      dome([0.31, 0.12, 0.69, 0.48], 6),
      flat([0.16, 0.19, 0.3, 0.41], 1),
      flat([0.7, 0.19, 0.84, 0.41], 1),
      stone([0.28, 0.51, 0.73, 0.84]),
      tower([0.8, 0.67, 0.9, 0.79], 9),
      approach([0.5, 0.98], [0.5, 0.51])
    ], { minWidth: 25, minDepth: 26, aspect: "compact" }),
    kit("\u56F4\u5ECA\u5927\u5EAD\u9662", [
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
    kit("\u5230\u8FBE\u4E0E\u793C\u62DC\u53CC\u9662", [
      fullEnclosure,
      flat([0.22, 0.12, 0.76, 0.3]),
      stone([0.23, 0.32, 0.75, 0.49]),
      flat([0.16, 0.52, 0.37, 0.62]),
      flat([0.62, 0.52, 0.84, 0.62]),
      earth([0.24, 0.66, 0.75, 0.88]),
      tower([0.13, 0.7, 0.22, 0.81], 9),
      approach([0.5, 0.98], [0.5, 0.33])
    ], { minWidth: 29, minDepth: 42, aspect: "deep" }),
    kit("\u4FA7\u5854\u4E34\u524D\u8857\u5E7F\u573A", [
      enclosure([0.07, 0.08, 0.93, 0.94], 0.71),
      flat([0.17, 0.16, 0.7, 0.39]),
      tower([0.77, 0.44, 0.88, 0.58], 10),
      stone([0.15, 0.51, 0.74, 0.88]),
      water([0.29, 0.53, 0.41, 0.63]),
      approach([0.71, 0.98], [0.69, 0.73], [0.53, 0.55], [0.53, 0.42])
    ], { minWidth: 28, minDepth: 26 })
  ];
  var masjid = [
    kit("\u8D34\u5DF7\u793C\u62DC\u5BA4", [
      flat([0.19, 0.25, 0.81, 0.65]),
      stone([0.28, 0.68, 0.74, 0.9]),
      approach([0.5, 0.98], [0.5, 0.66])
    ], { aspect: "compact" }),
    kit("\u7EB5\u6DF1\u7A84\u9662", [
      enclosure([0.12, 0.08, 0.89, 0.96]),
      flat([0.2, 0.16, 0.79, 0.41]),
      stone([0.22, 0.45, 0.76, 0.87]),
      water([0.28, 0.64, 0.42, 0.75]),
      approach([0.51, 0.98], [0.53, 0.43])
    ], { minWidth: 14, minDepth: 22, aspect: "deep" }),
    kit("\u8F6C\u89D2\u4FA7\u95E8\u9662", [
      enclosure([0.08, 0.08, 0.93, 0.95], 0.78),
      flat([0.13, 0.16, 0.65, 0.46]),
      tower([0.7, 0.22, 0.85, 0.37], 6),
      stone([0.17, 0.49, 0.85, 0.81]),
      approach([0.78, 0.98], [0.76, 0.75], [0.46, 0.52])
    ], { minWidth: 16, minDepth: 18 }),
    kit("\u5355\u4FA7\u5ECA\u5EAD", [
      flat([0.2, 0.15, 0.74, 0.42]),
      arcade([0.13, 0.44, 0.29, 0.83]),
      stone([0.32, 0.46, 0.84, 0.86]),
      water([0.68, 0.65, 0.79, 0.76]),
      approach([0.57, 0.98], [0.53, 0.46])
    ], { minWidth: 17, minDepth: 18, aspect: "wide" }),
    kit("\u53F0\u5730\u767B\u9636\u5C0F\u9662", [
      dome([0.38, 0.14, 0.82, 0.45], 4),
      flat([0.16, 0.21, 0.34, 0.39]),
      stone([0.33, 0.48, 0.85, 0.65]),
      steps(0.38, 0.67, 0.65, 0.83),
      approach([0.36, 0.98], [0.51, 0.84], [0.52, 0.47])
    ], { minWidth: 17, minDepth: 22, terrain: ["hill", "mountain", "valley"] })
  ];
  var academy = [
    kit("\u524D\u8BB2\u5802\u540E\u8BFE\u820D", [
      fullEnclosure,
      hall([0.23, 0.55, 0.76, 0.72], 3),
      wing([0.13, 0.16, 0.38, 0.42]),
      wing([0.63, 0.16, 0.87, 0.42]),
      earth([0.25, 0.76, 0.75, 0.91]),
      approach([0.5, 0.98], [0.51, 0.76]),
      approach([0.51, 0.76], [0.8, 0.76], [0.8, 0.48], [0.51, 0.46])
    ]),
    TownCivicGrounds.academyCourts,
    kit("\u4E09\u9762\u8BFE\u820D\u56F4\u5EAD", [
      hall([0.26, 0.16, 0.74, 0.32], 3),
      wing([0.13, 0.32, 0.26, 0.79]),
      wing([0.74, 0.32, 0.87, 0.79]),
      garden([0.31, 0.39, 0.69, 0.73]),
      approach([0.5, 0.98], [0.53, 0.84], [0.71, 0.77], [0.71, 0.37], [0.57, 0.35])
    ], { minWidth: 24, minDepth: 25 }),
    kit("\u4E34\u8857\u95E8\u5385\u8F6C\u5165\u5185\u9662", [
      enclosure([0.07, 0.08, 0.93, 0.95], 0.27),
      hall([0.11, 0.69, 0.4, 0.82], 2),
      hall([0.55, 0.17, 0.86, 0.44], 3),
      wing([0.15, 0.2, 0.31, 0.57]),
      stone([0.45, 0.48, 0.83, 0.74]),
      approach([0.27, 0.98], [0.29, 0.88], [0.48, 0.87], [0.59, 0.58], [0.65, 0.46])
    ], { minWidth: 23, minDepth: 24 }),
    kit("\u53F0\u5730\u5206\u7EA7\u8BFE\u820D", [
      hall([0.19, 0.12, 0.59, 0.29], 3),
      wing([0.64, 0.41, 0.86, 0.6], 0),
      wing([0.14, 0.66, 0.32, 0.84]),
      stone([0.24, 0.31, 0.58, 0.44]),
      steps(0.36, 0.57, 0.45, 0.7),
      approach([0.53, 0.98], [0.56, 0.79], [0.48, 0.69], [0.45, 0.31])
    ], { minWidth: 22, minDepth: 31, terrain: ["hill", "mountain", "valley"] })
  ];
  var madrasa = [
    kit("\u5355\u4E2D\u5EAD\u5C0F\u6559\u5BA4", [
      fullEnclosure,
      flat([0.23, 0.14, 0.78, 0.31]),
      flat([0.15, 0.35, 0.26, 0.78], 1),
      flat([0.74, 0.35, 0.85, 0.78], 1),
      stone([0.29, 0.37, 0.71, 0.83]),
      water([0.58, 0.51, 0.68, 0.62]),
      approach([0.5, 0.98], [0.5, 0.35])
    ]),
    kit("\u5E76\u5217\u53CC\u6559\u5B66\u9662", [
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
    kit("\u6CBF\u8857\u957F\u9662", [
      flat([0.13, 0.12, 0.42, 0.84], 1),
      flat([0.6, 0.17, 0.84, 0.35], 0),
      flat([0.65, 0.6, 0.87, 0.77], 0),
      stone([0.45, 0.38, 0.82, 0.58]),
      approach([0.56, 0.98], [0.54, 0.72], [0.54, 0.47], [0.49, 0.28])
    ], { minWidth: 21, minDepth: 23, aspect: "deep" }),
    kit("\u793C\u62DC\u5802\u4FA7\u63A5\u6559\u5B66\u9662", [
      dome([0.64, 0.15, 0.88, 0.44], 4),
      flat([0.14, 0.13, 0.52, 0.32]),
      arcade([0.15, 0.35, 0.23, 0.72]),
      stone([0.25, 0.36, 0.54, 0.75]),
      approach([0.52, 0.98], [0.61, 0.8], [0.75, 0.66], [0.76, 0.46]),
      approach([0.61, 0.8], [0.41, 0.68], [0.38, 0.35])
    ], { minWidth: 24, minDepth: 24 }),
    kit("\u6559\u5B66\u4E0E\u4F4F\u820D\u4E32\u9662", [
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
    kit("\u957F\u8F74\u6BBF\u796D", [
      fullEnclosure,
      hall([0.23, 0.14, 0.77, 0.41], 5),
      steps(0.35, 0.65, 0.42, 0.52),
      stone([0.19, 0.53, 0.81, 0.85]),
      wing([0.12, 0.25, 0.22, 0.48]),
      wing([0.78, 0.25, 0.88, 0.48]),
      approach([0.5, 0.98], [0.5, 0.54])
    ], { aspect: "deep" }),
    kit("\u9732\u5929\u575B\u53F0", [
      enclosure([0.08, 0.06, 0.92, 0.95]),
      earth([0.15, 0.16, 0.84, 0.83]),
      stone([0.32, 0.24, 0.68, 0.55]),
      steps(0.42, 0.58, 0.56, 0.74),
      wing([0.16, 0.18, 0.28, 0.36]),
      wing([0.72, 0.18, 0.84, 0.36]),
      approach([0.5, 0.98], [0.5, 0.75])
    ], { minWidth: 17, minDepth: 17, aspect: "compact" }),
    kit("\u5723\u6797\u56F4\u575B", [
      enclosure([0.08, 0.08, 0.92, 0.95], 0.33),
      garden([0.14, 0.18, 0.36, 0.69]),
      garden([0.69, 0.14, 0.86, 0.79]),
      stone([0.45, 0.29, 0.65, 0.5]),
      wing([0.46, 0.17, 0.63, 0.26], 0),
      approach([0.33, 0.98], [0.33, 0.81], [0.54, 0.72], [0.54, 0.51])
    ], { minWidth: 19, minDepth: 20 }),
    kit("\u89C2\u8C61\u53F0\u5EAD", [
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

