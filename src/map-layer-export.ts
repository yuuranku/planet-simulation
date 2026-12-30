type MapLayerId = "country" | "province" | "roads" | "cities" | "customLabels";
type ExportCityKind = "capital" | "metro" | "city" | "town" | "site";
type MapLayerPath = Path2D & { readonly west?: number; readonly east?: number };

interface ExportLayerPaths {
    readonly borders: Partial<Record<"country" | "frontier" | "province", MapLayerPath>>;
    readonly roads: Partial<Record<"trunk" | "regional" | "local" | "rail", MapLayerPath>>;
}

interface ExportLayerCity {
    readonly x: number;
    readonly y: number;
    readonly tier: string;
    readonly capital?: number;
    readonly type?: string;
}

interface ExportCustomLabel {
    readonly text: string;
    readonly pts: readonly (readonly [number, number])[];
    readonly size?: number;
    readonly weight?: number;
    readonly italic?: boolean;
    readonly halo?: number;
    readonly ls?: number;
    readonly color?: string;
    readonly angle?: number;
    readonly fitCurve?: boolean;
    readonly curveFill?: number;
    readonly autoOrient?: boolean;
    readonly flip?: boolean;
}

interface ExportLayerGrid {
    readonly width: number;
    readonly outputWidth: number;
    readonly shift: number;
}

type LayerBandPainter = (ctx: CanvasRenderingContext2D, start: number, rows: number) => void;

const exportMapLayers = [
    ["country", "国界"],
    ["province", "省界"],
    ["roads", "道路"],
    ["cities", "城市点位"],
    ["customLabels", "自定义嵌字"],
] as const;

function exportLayerPainter(
    key: MapLayerId,
    grid: ExportLayerGrid,
    paths: ExportLayerPaths,
    cities: readonly ExportLayerCity[],
    customLabels: readonly ExportCustomLabel[] = [],
): LayerBandPainter {
    const { width, outputWidth, shift } = grid;
    const scale = outputWidth / width;
    const weight = Math.pow(Math.max(1, outputWidth / 2048), 0.7);
    if (key === "customLabels") {
        const SERIF = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", serif';
        const items = (Array.isArray(customLabels) ? customLabels : []).filter(cl => cl && cl.text && Array.isArray(cl.pts) && cl.pts.length);
        return (ctx, start, rows) => {
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, -start);
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.lineJoin = "round";
            const bandTop = start, bandBottom = start + rows;
            for (const cl of items) {
                const str = String(cl.text).trim();
                if (!str)
                    continue;
                const size = Math.max(8, Math.min(48, Number(cl.size) || 14)) * weight;
                const fontStyle = cl.italic ? "italic " : "";
                ctx.font = `${fontStyle}${cl.weight || 600} ${size}px ${SERIF}`;
                const halo = (cl.halo ?? 3.2) * weight;
                const ls = (Number.isFinite(cl.ls) ? cl.ls : 2) * weight;
                const color = cl.color || "#3f3a36";
                const padY = size * 2 + halo + 16;
                if (cl.pts.length === 1) {
                    const x = ((((cl.pts[0][0] - shift) % width) + width) % width) * scale;
                    const y = cl.pts[0][1] * scale;
                    const ang = ((Number(cl.angle) || 0) * Math.PI) / 180;
                    const textHalf = Math.max(size, ctx.measureText(str).width * 0.5 + ls * str.length * 0.5);
                    if (y + textHalf + padY < bandTop || y - textHalf - padY >= bandBottom)
                        continue;
                    for (const off of [0, -outputWidth, outputWidth]) {
                        ctx.save();
                        ctx.translate(x + off, y);
                        ctx.rotate(ang);
                        if ("letterSpacing" in ctx)
                            ctx.letterSpacing = ls + "px";
                        ctx.lineWidth = halo;
                        ctx.strokeStyle = "rgba(255,255,255,.88)";
                        ctx.strokeText(str, 0, 0);
                        ctx.fillStyle = color;
                        ctx.fillText(str, 0, 0);
                        ctx.restore();
                    }
                    if ("letterSpacing" in ctx)
                        ctx.letterSpacing = "0px";
                    continue;
                }
                const sampled = window.MapView?.sampleCurve ? window.MapView.sampleCurve(cl.pts, width, 24) : null;
                if (!sampled || sampled.length < 4)
                    continue;
                let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                for (let i = 0; i < sampled.length; i += 2) {
                    const gx = sampled[i] - shift, sy = sampled[i + 1] * scale;
                    if (gx < minX) minX = gx;
                    if (gx > maxX) maxX = gx;
                    if (sy < minY) minY = sy;
                    if (sy > maxY) maxY = sy;
                }
                if (maxY + padY < bandTop || minY - padY >= bandBottom)
                    continue;
                const copies: number[] = typeof window.MapView?.lineCopies === "function"
                    ? window.MapView.lineCopies(width, minX, maxX, -size / Math.max(1e-6, scale), width + size / Math.max(1e-6, scale))
                    : (() => {
                        const first = Math.ceil((-size / Math.max(1e-6, scale) - maxX) / width);
                        const last = Math.floor((width + size / Math.max(1e-6, scale) - minX) / width);
                        const out: number[] = [];
                        for (let k = first; k <= last; k++) out.push(k);
                        return out;
                    })();
                const chars = [...str], n = chars.length;
                const cw = chars.map(ch => Math.max(size * 0.25, ctx.measureText(ch).width));
                const tw = cw.reduce((a, b) => a + b, 0);
                const fitCurve = cl.fitCurve !== false;
                const fillRatio = Math.max(0.25, Math.min(0.96, Number(cl.curveFill) || 0.78));
                for (const copy of copies) {
                    const pts: [number, number][] = [], cum = [0];
                    for (let i = 0; i < sampled.length; i += 2) {
                        const sx = (sampled[i] - shift + copy * width) * scale, sy = sampled[i + 1] * scale;
                        if (pts.length) {
                            const prev = pts[pts.length - 1];
                            const dl = Math.hypot(sx - prev[0], sy - prev[1]);
                            if (dl < 0.5)
                                continue;
                            cum.push(cum[cum.length - 1] + dl);
                        }
                        pts.push([sx, sy]);
                    }
                    const L = cum[cum.length - 1];
                    if (pts.length < 2 || L < 4)
                        continue;
                    const at = (d0: number) => {
                        const dd = Math.max(0, Math.min(L, d0));
                        let lo = 0, hi = cum.length - 1;
                        while (hi - lo > 1) {
                            const m = (lo + hi) >> 1;
                            if (cum[m] <= dd) lo = m; else hi = m;
                        }
                        const t = (dd - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
                        return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t];
                    };
                    let gap = ls;
                    if (fitCurve && n > 1)
                        gap = Math.max(ls, Math.min(size * 3.8, (L * fillRatio - tw) / (n - 1)));
                    const span = tw + gap * Math.max(0, n - 1), dStart = (L - span) * 0.5;
                    const pStart = pts[0], pEnd = pts[pts.length - 1];
                    const steep = Math.abs(pEnd[1] - pStart[1]) > Math.abs(pEnd[0] - pStart[0]) * 1.45;
                    let rev = cl.autoOrient !== false ? (steep ? pEnd[1] < pStart[1] : pEnd[0] < pStart[0]) : false;
                    if (cl.flip) rev = !rev;
                    let pos = 0;
                    const tanStep = Math.max(size * 0.55, 3);
                    for (let j = 0; j < n; j++) {
                        const mid = rev ? dStart + span - (pos + cw[j] * 0.5) : dStart + pos + cw[j] * 0.5;
                        const [x, y] = at(mid), p0 = at(mid - tanStep), p1 = at(mid + tanStep);
                        let dx = p1[0] - p0[0], dy = p1[1] - p0[1];
                        if (rev) { dx = -dx; dy = -dy; }
                        let ang: number;
                        if (steep) {
                            const tiltFromVert = Math.atan2(dx, Math.abs(dy) < 1e-4 ? 1e-4 : dy);
                            ang = Math.max(-0.42, Math.min(0.42, -tiltFromVert * 0.45));
                        } else {
                            ang = Math.atan2(dy, dx);
                            while (ang > Math.PI / 2) ang -= Math.PI;
                            while (ang < -Math.PI / 2) ang += Math.PI;
                            ang = Math.max(-1.15, Math.min(1.15, ang));
                        }
                        ctx.save();
                        ctx.translate(x, y);
                        ctx.rotate(ang);
                        ctx.lineWidth = halo;
                        ctx.strokeStyle = "rgba(255,255,255,.88)";
                        ctx.strokeText(chars[j], 0, 0);
                        ctx.fillStyle = color;
                        ctx.fillText(chars[j], 0, 0);
                        ctx.restore();
                        pos += cw[j] + gap;
                    }
                }
            }
            ctx.restore();
        };
    }
    if (key === "cities") {
        const icons = window.MapIcons;
        // Keep each symbol centered on its world coordinate, even across the seam.
        const markers = cities.filter(city => Number.isFinite(city.x) && Number.isFinite(city.y)).map(city => {
            const kind: ExportCityKind = city.capital !== undefined ? "capital"
                : city.tier === "metropolis" ? "metro"
                : city.tier === "city" || city.tier === "site" ? city.tier
                : "town";
            const x = (((city.x - shift) % width) + width) % width * scale;
            const y = city.y * scale;
            const r = icons.R0[kind] * weight;
            return { kind, x, y, r, port: icons.portOf(city) };
        }).sort((a, b) => a.r - b.r);
        return (ctx, start, rows) => {
            ctx.setTransform(1, 0, 0, 1, 0, -start);
            for (const { kind, x, y, r, port } of markers) {
                if (y + r + 12 < start || y - r - 2 >= start + rows) continue;
                const draw = (at: number) => icons.drawCity(ctx, at, y, kind, { r, port });
                draw(x);
                if (x < r + 6) draw(x + outputWidth);
                if (x > outputWidth - r - 6) draw(x - outputWidth);
            }
        };
    }

    const strokes: Array<{ path: Path2D; color: string; width: number; dash: number[] }> = [];
    const unit = weight / scale;
    const wrap = (source?: MapLayerPath) => {
        if (source?.west === undefined || source.east === undefined) return null;
        const path = new Path2D();
        const copies = window.MapView.lineCopies(width, source.west, source.east, shift - 4 * unit, shift + width + 4 * unit);
        for (const copy of copies) path.addPath(source, new DOMMatrix([1, 0, 0, 1, copy * width - shift, 0]));
        return path;
    };
    const line = (path: Path2D, color: string, thickness: number, dash: number[] = []) => {
        strokes.push({ path, color, width: thickness * unit, dash: dash.map(value => value * unit) });
    };
    const cased = (source: MapLayerPath | undefined, color: string, casing: number, core: number, dash: number[] = []) => {
        const path = wrap(source);
        if (!path) return;
        line(path, "rgba(255,253,247,.78)", casing, dash);
        line(path, color, core, dash);
    };

    if (key === "country") {
        cased(paths.borders.country, "#493832", 2.9, 1.3);
        cased(paths.borders.frontier, "#795b46", 2.1, 0.9, [3, 2.5]);
    } else if (key === "province") {
        cased(paths.borders.province, "#706a62", 1.8, 0.9, [3, 2.5]);
    } else {
        const roads = new Map<string, Path2D | null>();
        for (const { key: grade, color, width } of window.MapView.roadStrokes(10, window.app.aux.style === "modern")) {
            if (!roads.has(grade)) roads.set(grade, wrap(paths.roads[grade as "trunk" | "regional" | "local" | "rail"]));
            const road = roads.get(grade);
            if (road) line(road, color, width);
        }
        const rail = wrap(paths.roads.rail);
        if (rail) {
            line(rail, "#3a3f46", 1.7);
            line(rail, "#fff", 0.75, [3, 3]);
        }
    }
    return (ctx, start) => {
        ctx.setTransform(scale, 0, 0, scale, 0, -start);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const stroke of strokes) {
            ctx.strokeStyle = stroke.color;
            ctx.lineWidth = stroke.width;
            ctx.setLineDash(stroke.dash);
            ctx.stroke(stroke.path);
        }
        ctx.setLineDash([]);
    };
}

interface Window {
    readonly MapView: {
        sampleCurve(points: ExportCustomLabel["pts"], width: number, steps: number): ArrayLike<number>;
        lineCopies(width: number, west: number, east: number, left: number, right: number): number[];
        roadStrokes(zr: number, light: boolean): Array<{ key: string; color: string; width: number }>;
    };
    readonly app: {
        readonly aux: { readonly style: string };
    };
    readonly MapIcons: {
        readonly R0: Record<ExportCityKind, number>;
        portOf(city: ExportLayerCity): boolean;
        drawCity(ctx: CanvasRenderingContext2D, x: number, y: number, kind: ExportCityKind, options: { r: number; port: boolean }): void;
    };
    readonly MapLayerExport: typeof mapLayerExport;
}

const mapLayerExport = { layers: exportMapLayers, painter: exportLayerPainter };
Object.defineProperty(window, "MapLayerExport", { value: mapLayerExport });
