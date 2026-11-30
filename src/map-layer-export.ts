type MapLayerId = "country" | "province" | "roads" | "cities";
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
] as const;

function exportLayerPainter(
    key: MapLayerId,
    grid: ExportLayerGrid,
    paths: ExportLayerPaths,
    cities: readonly ExportLayerCity[],
): LayerBandPainter {
    const { width, outputWidth, shift } = grid;
    const scale = outputWidth / width;
    const weight = Math.pow(Math.max(1, outputWidth / 2048), 0.7);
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
        cased(paths.roads.local, "#ad7f57", 1.8, 0.85);
        cased(paths.roads.regional, "#d68845", 2.4, 1.25);
        cased(paths.roads.trunk, "#c2462f", 3.4, 1.9);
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
        lineCopies(width: number, west: number, east: number, left: number, right: number): number[];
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
