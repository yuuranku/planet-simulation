  // 星球推演 · 城市生成器源码/src/seat-kits.ts
interface SeatBuilder {
    roof(...args: any[]): void;
    court(...args: any[]): void;
    path(...args: any[]): void;
    wall(...args: any[]): void;
}
interface SeatKit {
    name: string;
    aspect?: string;
    terrain?: string[];
    minWidth?: number;
    minDepth?: number;
    build?(p: SeatBuilder): void;
    [key: string]: any;
}
  var civicSeatKits: Record<string, SeatKit[]> = {
    yamen: [
      { name: "\u4E34\u8857\u4E00\u8FDB\u5C0F\u7F72", build(p: SeatBuilder) {
        p.roof(0.18, 0.13, 0.82, 0.4, "hall", 3);
        p.roof(0.09, 0.47, 0.28, 0.76, "wing", 2, 1);
        p.court(0.28, 0.43, 0.8, 0.88, "stone");
        p.path(0.5, 0.98, 0.5, 0.42);
      } },
      { name: "\u524D\u7F72\u540E\u5B85", aspect: "deep", minDepth: 28, build(p: SeatBuilder) {
        p.roof(0.22, 0.11, 0.72, 0.29, "wing", 2);
        p.roof(0.16, 0.43, 0.84, 0.6, "hall", 4);
        p.roof(0.09, 0.3, 0.22, 0.39, "shed");
        p.roof(0.77, 0.64, 0.91, 0.87, "wing", 2, 1);
        p.court(0.26, 0.3, 0.77, 0.41, "garden");
        p.court(0.22, 0.63, 0.76, 0.91, "stone");
        p.path(0.5, 0.98, 0.5, 0.61);
      } },
      { name: "\u5DE6\u53F3\u5206\u7F72\u53CC\u9662", aspect: "wide", minWidth: 33, build(p: SeatBuilder) {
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
      { name: "\u6CBF\u4FA7\u8857\u6298\u8FDB\u5E9C\u7F72", minWidth: 24, minDepth: 27, build(p: SeatBuilder) {
        p.roof(0.12, 0.17, 0.64, 0.37, "hall", 4);
        p.roof(0.74, 0.15, 0.89, 0.5, "wing", 2, 1);
        p.roof(0.12, 0.61, 0.26, 0.84, "wing", 2, 1);
        p.court(0.3, 0.43, 0.78, 0.66, "stone");
        p.path(0.65, 0.97, 0.65, 0.58);
        p.path(0.65, 0.58, 0.39, 0.58);
        p.path(0.39, 0.58, 0.39, 0.38);
      } },
      { name: "\u5761\u5730\u5206\u53F0\u7F72\u9662", terrain: ["hill", "mountain", "valley", "pass"], aspect: "deep", minDepth: 34, build(p: SeatBuilder) {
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
      { name: "\u5E7F\u573A\u8FB9\u5ECA\u5385", aspect: "wide", build(p: SeatBuilder) {
        p.roof(0.14, 0.16, 0.85, 0.49, "hall", 4);
        p.roof(0.08, 0.55, 0.27, 0.75, "wing", 2);
        p.court(0.29, 0.52, 0.89, 0.93, "stone");
        p.path(0.5, 0.98, 0.5, 0.51);
      } },
      { name: "\u8857\u89D2\u4E3B\u5385\u4E0E\u4FA7\u5854", aspect: "compact", minWidth: 22, build(p: SeatBuilder) {
        p.roof(0.12, 0.17, 0.6, 0.56, "hall", 4, 1);
        p.roof(0.66, 0.57, 0.86, 0.78, "tower", 5);
        p.roof(0.65, 0.22, 0.88, 0.42, "wing", 2);
        p.court(0.3, 0.6, 0.64, 0.91, "stone");
        p.path(0.5, 0.97, 0.39, 0.58);
      } },
      { name: "\u5BA1\u8BAE\u5385\u4E0E\u529E\u4E8B\u9662", minWidth: 30, build(p: SeatBuilder) {
        p.roof(0.09, 0.15, 0.42, 0.66, "hall", 4, 1);
        p.roof(0.59, 0.19, 0.88, 0.36, "wing", 3);
        p.roof(0.74, 0.44, 0.89, 0.65, "wing", 2, 1);
        p.court(0.5, 0.39, 0.72, 0.72, "lawn");
        p.path(0.56, 0.98, 0.56, 0.38);
      } },
      { name: "\u8D2F\u901A\u8857\u5DF7\u53CC\u95E8\u5385", aspect: "deep", minDepth: 29, build(p: SeatBuilder) {
        p.roof(0.14, 0.26, 0.43, 0.76, "hall", 4, 1);
        p.roof(0.61, 0.18, 0.89, 0.43, "wing", 2);
        p.roof(0.61, 0.55, 0.89, 0.81, "wing", 2);
        p.court(0.46, 0.43, 0.59, 0.69, "stone");
        p.path(0.52, 0.98, 0.52, 0.04, 5);
      } },
      { name: "\u9AD8\u9636\u8BAE\u4E8B\u5385", terrain: ["hill", "valley"], minDepth: 26, build(p: SeatBuilder) {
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
  var seatForms: Record<string, SeatKit[]> = {
    palace: [
      { name: "\u5355\u8F74\u524D\u671D\u540E\u5BDD", aspect: "deep" },
      { name: "\u53CC\u8F74\u793C\u9662\u4E0E\u653F\u52A1\u9662", aspect: "wide", minWidth: 44 },
      { name: "\u5C42\u53E0\u53F0\u5730\u5BAB\u533A", terrain: ["hill", "valley", "mountain"], minDepth: 38 },
      { name: "\u4E34\u6C34\u504F\u8F74\u5BAB\u82D1", terrain: ["river", "coast", "estuary", "lake"], minWidth: 32 },
      { name: "\u65E7\u57CE\u591A\u9662\u76F8\u63A5", aspect: "compact", minWidth: 34, minDepth: 32 }
    ],
    "palace-wing": [
      { name: "\u5355\u9662\u5BF9\u5802" },
      { name: "\u524D\u540E\u53CC\u9662", aspect: "deep", minDepth: 27 },
      { name: "\u5DE6\u53F3\u5E76\u9662", aspect: "wide", minWidth: 26 },
      { name: "\u5ECA\u63A5\u6298\u89D2\u9662", minWidth: 22 },
      { name: "\u9519\u53F0\u4E32\u9662", terrain: ["hill", "valley", "mountain"], minDepth: 30 }
    ],
    castle: [
      { name: "\u7D27\u51D1\u4E3B\u5854\u5BE8\u9662", aspect: "compact" },
      { name: "\u524D\u5916\u9662\u540E\u5185\u5821", minDepth: 26 },
      { name: "\u5761\u810A\u591A\u9662\u4E32\u8054", aspect: "deep", terrain: ["hill", "mountain", "pass"], minDepth: 32 },
      { name: "\u53F0\u5730\u6298\u7EBF\u4E32\u9662", terrain: ["hill", "valley", "mountain"], minDepth: 29 },
      { name: "\u6C34\u5CB8\u504F\u8F74\u53CC\u5165\u53E3\u5821", aspect: "wide", terrain: ["river", "estuary", "coast"], minWidth: 27 }
    ]
  };
  var wardNames: Record<string, string[]> = {
    forecourt: ["\u76F4\u8F74\u957F\u5EAD", "\u4E24\u7FFC\u77ED\u5ECA", "\u6A2A\u5EAD\u63A5\u6BBF", "\u4E8C\u7EA7\u53F0\u524D\u5EAD"],
    office: ["\u6B63\u5802\u52A0\u4E00\u7FFC", "\u53CC\u7FFC\u529E\u4E8B\u9662", "\u6848\u724D\u5E76\u9662", "\u6298\u8FDB\u7F72\u9662"],
    guard: ["\u5355\u4FA7\u8425\u623F", "\u53CC\u8425\u5939\u9662", "\u6298\u89D2\u5206\u8425", "\u524D\u503C\u5B88\u540E\u8425\u820D"],
    residence: ["\u5355\u9662\u5BF9\u5802", "\u4F1A\u5BA2\u4E0E\u8D77\u5C45\u53CC\u9662", "\u4EB2\u65CF\u5E76\u9662", "\u5ECA\u63A5\u53F0\u5730\u5185\u5EF7"],
    service: ["\u4ED3\u5ED2\u56F4\u9662", "\u4ED3\u53A8\u5E76\u9662", "\u7A7F\u884C\u540E\u52E4\u9662", "\u8D34\u5899\u5206\u6BB5\u5E93\u9662"],
    garden: ["\u5BF9\u5F84\u5C0F\u56ED", "\u56DE\u6E38\u6797\u9662", "\u4FA7\u4EAD\u6C34\u5EAD", "\u987A\u5761\u4E32\u56ED"]
  };
  var palaceWingForms = Object.fromEntries(
    Object.entries(wardNames).map(([use, names]) => ["wing-" + use, names.map((name, i) => ({
      name,
      minWidth: i ? 21 : void 0,
      minDepth: i ? 22 : void 0
    }))])
  );

