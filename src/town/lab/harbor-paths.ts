  // 星球推演 · 城市生成器源码/src/harbor-paths.ts
interface HarborPathLayers {
    footprint: Path2D;
    borders: Path2D;
    joints: Path2D;
    posts: Path2D;
    freight: Path2D;
    bindings: Path2D;
}
interface HarborDockPath {
    poly: number[];
    kind: string;
    [key: string]: any;
}
type HarborSurface = "timber" | "stone" | "mole";
interface HarborPaletteColor {
    fill: string;
    rim: string;
    edge: string;
    seam: string;
}
  function layers(): HarborPathLayers {
    return { footprint: new Path2D(), borders: new Path2D(), joints: new Path2D(), posts: new Path2D(), freight: new Path2D(), bindings: new Path2D() };
  }
  function harborPaths(docks: HarborDockPath[], stoneQuay: boolean) {
    const paths: Record<HarborSurface, HarborPathLayers> = { timber: layers(), stone: layers(), mole: layers() };
    for (const dock of docks) {
      let point = function(t: number, v: number): [number, number] {
        const ax = q2[0] + (q2[2] - q2[0]) * t, ay = q2[1] + (q2[3] - q2[1]) * t;
        const bx = q2[6] + (q2[4] - q2[6]) * t, by = q2[7] + (q2[5] - q2[7]) * t;
        return [ax + (bx - ax) * v, ay + (by - ay) * v];
      };
      const q2 = dock.poly;
      const mole = dock.kind === "mole";
      const pier = dock.kind.startsWith("pier");
      const surface = mole ? "mole" : pier || !stoneQuay ? "timber" : "stone";
      const group = paths[surface];
      const outline2 = group.footprint;
      outline2.moveTo(q2[0], q2[1]);
      outline2.lineTo(q2[2], q2[3]);
      outline2.lineTo(q2[4], q2[5]);
      outline2.lineTo(q2[6], q2[7]);
      outline2.closePath();
      const length = (Math.hypot(q2[2] - q2[0], q2[3] - q2[1]) + Math.hypot(q2[4] - q2[6], q2[5] - q2[7])) / 2;
      const width = (Math.hypot(q2[6] - q2[0], q2[7] - q2[1]) + Math.hypot(q2[4] - q2[2], q2[5] - q2[3])) / 2;
      if (length < 1 || width < 1) continue;
      const inset = Math.min(0.24, (mole ? 1.5 : 0.55) / width);
      for (const side of [inset, 1 - inset]) {
        group.borders.moveTo(...point(0, side));
        group.borders.lineTo(...point(1, side));
      }
      const divisions = Math.max(1, Math.round(length / (surface === "timber" ? 1.8 : 3.6)));
      for (let i = 0; i < divisions; i++) {
        const t = (i + 0.5) / divisions;
        group.joints.moveTo(...point(t, inset));
        group.joints.lineTo(...point(t, surface === "timber" ? 1 - inset : Math.min(0.4, inset + 1 / width)));
        if (surface !== "timber") {
          group.joints.moveTo(...point((i + 0.85) / divisions, 1 - inset));
          group.joints.lineTo(...point((i + 0.85) / divisions, Math.max(0.6, 1 - inset - 1 / width)));
        }
      }
      if (pier && width >= 6.5 && length >= 29) {
        const stacks = length >= 50 ? 2 : 1;
        for (let j = 0; j < stacks; j++) {
          const t = 0.26 + 0.3 * j, depth = Math.min(0.25, 1.7 / width);
          for (let k = 0; k < (j === 0 ? 2 : 1); k++) {
            const start = t + k * 2.7 / length, end = start + 2.1 / length;
            const crate = group.freight;
            crate.moveTo(...point(start, 0.17));
            crate.lineTo(...point(end, 0.17));
            crate.lineTo(...point(end, 0.17 + depth));
            crate.lineTo(...point(start, 0.17 + depth));
            crate.closePath();
            group.bindings.moveTo(...point((start + end) / 2, 0.17));
            group.bindings.lineTo(...point((start + end) / 2, 0.17 + depth));
          }
        }
      }
      if (pier) {
        const pairs = Math.max(1, Math.round(length / 9));
        for (let i = 0; i < pairs; i++) for (const side of [inset, 1 - inset]) {
          const [x, y] = point((i + 0.55) / pairs, side);
          const radius = Math.min(0.62, width * 0.1);
          group.posts.moveTo(x + radius, y);
          group.posts.arc(x, y, radius, 0, Math.PI * 2);
        }
      }
    }
    return paths;
  }
  var palette: Record<HarborSurface, HarborPaletteColor> = {
    mole: { fill: "#9c9683", rim: "#605c50", edge: "#c7c1a9", seam: "#787361" },
    stone: { fill: "#bab09b", rim: "#706955", edge: "#e0d4b9", seam: "#887f69" },
    timber: { fill: "#ab8760", rim: "#614a35", edge: "#c6a57a", seam: "#806447" }
  };
  function paintHarbor(ctx: CanvasRenderingContext2D, paths: Record<HarborSurface, HarborPathLayers>, scale: number) {
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "butt";
    for (const kind of ["mole", "stone", "timber"] as const) {
      const layer = paths[kind], color = palette[kind];
      ctx.lineWidth = Math.max(0.9, 0.95 / scale);
      ctx.strokeStyle = color.rim;
      ctx.stroke(layer.footprint);
      ctx.fillStyle = color.fill;
      ctx.fill(layer.footprint);
      if (scale < 0.48) continue;
      ctx.strokeStyle = color.edge;
      ctx.lineWidth = kind === "mole" ? 0.9 : 0.55;
      ctx.stroke(layer.borders);
      if (scale < 1.15) continue;
      ctx.strokeStyle = color.seam;
      ctx.lineWidth = 0.32;
      ctx.stroke(layer.joints);
      ctx.fillStyle = color.rim;
      ctx.fill(layer.posts);
      ctx.fillStyle = "#b99661";
      ctx.fill(layer.freight);
      ctx.strokeStyle = "#70593f";
      ctx.lineWidth = 0.3;
      ctx.stroke(layer.freight);
      ctx.stroke(layer.bindings);
    }
    ctx.restore();
  }

