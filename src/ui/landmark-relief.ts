// Cartographic relief at world scale. Sample the same erosion profile and local
// axes as the full site, tapering its cut boundary into the world height field.
const LandmarkRelief = (() => {
    const { sin, cos, min, max, hypot, PI } = Math;
    type Point = LandmarkPoint;
    type Surface = { p: Point; edge: number; ink: number; wet: boolean };
    type Detail = (feature: WonderOutcrop) => readonly LandmarkFace[];
    function draw(id: string, form: number, fine: boolean, mesh: LandmarkFace[], detail: Detail) {
        const n = fine ? (id === 'magic-tortoise' ? 151 : 103) : 53,
            half = 1120,
            cf = (2 * half) / (n - 1);
        const dem = new Float32Array(n * n),
            depth = new Float32Array(n * n),
            wd = new Float32Array(n * n).fill(half);
        const kind = new Uint8Array(n * n);
        const { weight, tint, site } = LandmarkTerrain.sculpt(
            { nf: n, cf, dem, depth, wd, kind },
            { id, form, half, siteHalf: half, heading: PI / 2, seaHeading: PI / 2 }
        );
        const { unit } = site;
        const step = cf / unit;
        const sink = id === 'nat-sinkholes';
        const inlet = id === 'nat-mangrove' || id === 'magic-tidemeadow' || id === 'nat-icefjord';
        const wave = LandmarkPlan.variation(form).phase;
        const width = id === 'nat-dunes' ? 11.18 : 11.76;
        const envelope = (x: number, y: number) => {
            // The outflow pool lies beyond the last row of travertine bowls.
            const scale = id === 'nat-travertine' && y > 0 ? 0.84 : inlet ? 1.15 : 1.06;
            return width - hypot(x, y * scale) + 0.55 * cos(0.74 * y + wave) + 0.52 * sin(x * 0.96 + wave);
        };
        const surface: Surface[] = [];
        const radius = Math.ceil(13.5 / step);
        const lo = (n - 1) / 2 - radius,
            hi = n - 1 - lo;
        const elevation = (i: number) => (dem[i] + max(0, depth[i])) / unit;
        const elevationAt = (i: number) => max(0.03, elevation(i) + (sink ? 1.21 : 0.07));
        const sample = (x: number, y: number) => Math.round((half + x) / cf) + n * Math.round((half + y) / cf);
        for (let j = lo; j <= hi; j++) {
            for (let i = lo; i <= hi; i++) {
                const x = (i * cf - half) / unit,
                    y = (j * cf - half) / unit,
                    k = j * n + i;
                const wet = !!kind[k],
                    z = elevationAt(k);
                let boundary = id === 'magic-tortoise' ? dem[k] / unit : envelope(x, y);
                // Keep separate rock groups, channels, pools and outlying fissures.
                if (!wet && !inlet && id !== 'nat-dunes') boundary = min(boundary, (weight[k] - 0.065) * 3.4);
                if (id === 'nat-dunes') boundary = min(boundary, (z - 0.18) * 4);
                const blend = id === 'magic-tortoise' ? 1 : min(1, max(0, boundary / 1.31));
                const tone = wet ? [63, 157, 169] : [145, 142, 97];
                LandmarkTerrain.color(tone, 0, id, wet, weight[k], tint[k], 0);
                const channel = (q: number) => min(255, max(0, Math.round(q)));
                const ink = (channel(tone[0]) << 16) | (channel(tone[1]) << 8) | channel(tone[2]);
                surface[k] = { p: [x, y, z * blend], edge: boundary, ink, wet };
            }
        }
        function boundary(a: Surface, b: Surface): Point {
            const t = a.edge / (a.edge - b.edge);
            return [a.p[0] + t * (b.p[0] - a.p[0]), a.p[1] + t * (b.p[1] - a.p[1]), 0];
        }
        function facet(a: Surface, b: Surface, c: Surface) {
            const vertices = [a, b, c];
            const inside = vertices.filter((q) => q.edge > 0);
            if (!inside.length) return;
            const wet = inside.filter((q) => q.wet);
            const color = (wet.length * 2 >= inside.length ? wet[0] : inside.find((q) => !q.wet)!).ink;
            if (inside.length === 3) {
                mesh.push([color, a.p, b.p, c.p]);
                return;
            }
            const clipped: Point[] = [];
            for (let j = 0; j < 3; j++) {
                const p = vertices[j],
                    next = vertices[(j + 1) % 3];
                if (p.edge > 0) clipped.push(p.p);
                if (p.edge > 0 !== next.edge > 0) clipped.push(boundary(p, next));
            }
            for (let i = 2; i < clipped.length; i++) mesh.push([color, clipped[0], clipped[i - 1], clipped[i]]);
        }
        for (let j = lo; j < hi; j++)
            for (let i = lo; i < hi; i++) {
                const k = i + n * j;
                facet(surface[k], surface[k + 1], surface[k + n]);
                facet(surface[k + n], surface[k + 1], surface[k + n + 1]);
            }
        // Match the two triangles emitted for each patch, including the
        // thinning fringe. A single centre height would expose the downhill toes.
        function floorAt(x: number, y: number) {
            const a = x / step + (n - 1) / 2, b = y / step + (n - 1) / 2;
            const i = Math.floor(a), j = Math.floor(b);
            if (i < lo || i >= hi || j < lo || j >= hi) return 0;
            const k = i + n * j, u = a - i, v = b - j;
            const right = surface[k + 1].p[2], below = surface[k + n].p[2];
            return u + v <= 1
                ? surface[k].p[2] * (1 - u - v) + right * u + below * v
                : surface[k + 1 + n].p[2] * (u + v - 1) + right * (1 - v) + below * (1 - u);
        }
        for (const o of site.features) {
            const x = o.x / unit,
                y = o.y / unit;
            if (envelope(x, y) < 0.42) continue;
            const k = sample(o.x, o.y),
                q = surface[k];
            if (!q || q.edge < 0.21) continue;
            const small = o.size < unit * 0.89;
            // The six sedge poses encode local inundation. Sample by tuft
            // index so an entire band of leaning grass cannot disappear.
            const index = o.type === 'sedge' ? Math.floor(o.key / 6) : o.key;
            if (small && index % (fine ? 2 : 7) !== 0) continue;
            const scale = (o.size / unit) * (small ? (fine ? 1.21 : 1.7) : 1);
            const u = cos(o.angle) * scale,
                v = sin(o.angle) * scale;
            const point = (p: LandmarkVertex): LandmarkVertex => {
                const [a, b, c] = p;
                const px = x + u * a - v * b, py = y + v * a + u * b;
                const z = p.onBed ? floorAt(px, py) : q.p[2];
                const out: LandmarkVertex = [px, py, z + c * scale];
                if (p.tint !== undefined) out.tint = p.tint;
                if (p.alpha !== undefined) out.alpha = p.alpha;
                return out;
            };
            for (const [ink, a, b, c] of detail(o)) mesh.push([ink, point(a), point(b), point(c)]);
        }
    }
    return { draw };
})();
