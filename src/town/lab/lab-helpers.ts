// Fork-only helpers extracted from site/engine/town/town-lab.js:
// cropColors from the landscape-art segment (line 75);
// gateForm/gatePieces/bridgeForm/bridgePieces from the public-forms segment (lines 6772-6816).
// These definitions exist in the lab fork but not in the current src/town sources.
interface LabGateFeature {
    courtGate?: string;
    seatGate?: boolean;
    innerGate?: boolean;
    s: number;
    x: number;
    y: number;
    [key: string]: unknown;
}
type LabGateForm = "paired" | "porch" | "forecourt" | "tower" | "shoulders";
interface LabBridgeRoad {
    pts: ArrayLike<number>;
    cls: number;
    [key: string]: any;
}
type LabBridgeForm = "moat" | "ramp" | "timber" | "plaza" | "bank";
  function cropColors(traditional: string[], landscape: any): string[] {
    const art = landscapeArt(landscape);
    if (art === palettes['temperate']) return traditional;
    const crop = art.garden;
    return traditional.map((color) => {
      const base = rgb(color.slice(1)).map((value, i) => Math.round(value * 0.54 + crop[i] * 0.46));
      return "rgb(" + base.join(",") + ")";
    });
  }
  function gateForm(f: LabGateFeature, east: boolean): LabGateForm {
    if (f.courtGate) return f.courtGate === "private" ? "paired" : "porch";
    if (f.seatGate) return f.s > 16 && east ? "forecourt" : f.s > 10 ? "paired" : "porch";
    if (f.innerGate || f.s < 10) return "porch";
    if (f.s < 17) return "tower";
    const district = Math.abs(Math.floor(f.x / 70) * 19 + Math.floor(f.y / 70) * 13) % 3;
    return ["paired", "forecourt", "shoulders"][district] as LabGateForm;
  }
  function gatePieces(form: LabGateForm): Array<[number, number, number, number]> {
    switch (form) {
      case "porch":
        return [[0, 0, 0.36, 0.58]];
      case "paired":
        return [[0, -0.39, 0.4, 0.25], [0, 0.39, 0.4, 0.25], [0, 0, 0.25, 0.31]];
      case "tower":
        return [[0, 0, 0.52, 0.55], [0, -0.49, 0.3, 0.17], [0, 0.49, 0.3, 0.17]];
      case "forecourt":
        return [[0, 0, 0.34, 0.59], [0.42, -0.44, 0.25, 0.13], [0.42, 0.44, 0.25, 0.13]];
      case "shoulders":
        return [[0, 0, 0.28, 0.54], [0, -0.52, 0.38, 0.16], [0, 0.52, 0.38, 0.16]];
    }
  }
  function bridgeForm(road: LabBridgeRoad, stone3: boolean, moat: boolean, endpoints: ArrayLike<number> | undefined): LabBridgeForm {
    const pts = road.pts, span = Math.hypot(pts[2] - pts[0], pts[3] - pts[1]);
    if (moat) return "moat";
    if (endpoints && Math.abs(endpoints[0] - endpoints[1]) > Math.max(2, span * 0.04)) return "ramp";
    if (!stone3 && span < 26) return "timber";
    if (stone3 && (road.cls < 1 || span > 29)) return "plaza";
    return "bank";
  }
  function bridgePieces(form: LabBridgeForm, width: number, span: number): Array<[number, number, number, number]> {
    const depth = Math.min(span * 0.17, width * 0.92), w = width / 2;
    switch (form) {
      case "timber":
        return [];
      case "plaza":
        return [[0, -0.33, w * 1.05, depth], [1, 0.33, w * 1.05, depth]];
      case "ramp":
        return [[1, 0.45, w * 0.78, depth], [0, -0.16, w * 0.65, depth * 0.56]];
      case "bank":
        return [[0, -0.22, w * 0.8, depth * 0.68], [1, 0.22, w * 0.8, depth * 0.68]];
      case "moat":
        return [[0, -0.28, w * 0.9, depth * 0.6], [1, 0.28, w * 0.9, depth * 0.6]];
    }
  }
