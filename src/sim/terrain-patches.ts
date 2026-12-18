// Controlled terrain height patches. Only procedural terrain (not uploaded maps or authored drafts) is allowed.
// Each patch is a bounded circular falloff in grid cells; downstream climate/hydro/coast consume the changed elevation.
(function (G: typeof globalThis) {
    'use strict';
    type Patch = Readonly<{ x: number; y: number; radius: number; delta: number }>;
    type PatchTarget = { W: number; H: number; elev: Float32Array | number[]; minE?: number; maxE?: number };
    const MAX_PATCHES = 32;
    const MAX_RADIUS = 64;
    const MAX_DELTA = 3000;
    function validate(raw: unknown, bounds?: { W: number; H: number }): readonly Patch[] {
        if (!Array.isArray(raw)) throw Error('地形补丁必须为数组');
        if (raw.length > MAX_PATCHES) throw Error('地形补丁最多 ' + MAX_PATCHES + ' 条');
        const seen = new Set<string>();
        return Object.freeze(raw.map((entry, index) => {
            if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw Error('地形补丁 #' + index + ' 无效');
            const value = entry as Record<string, unknown>;
            for (const key of Object.keys(value)) if (!['x', 'y', 'radius', 'delta'].includes(key)) throw Error('地形补丁含未知字段 ' + key);
            const x = value['x'], y = value['y'], radius = value['radius'], delta = value['delta'];
            if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x > 65535) throw Error('地形补丁 x 无效');
            if (typeof y !== 'number' || !Number.isInteger(y) || y < 0 || y > 32767) throw Error('地形补丁 y 无效');
            if (typeof radius !== 'number' || !Number.isInteger(radius) || radius < 1 || radius > MAX_RADIUS) throw Error('地形补丁半径需为 1–' + MAX_RADIUS + ' 格');
            if (typeof delta !== 'number' || !Number.isFinite(delta) || Math.abs(delta) > MAX_DELTA) throw Error('地形补丁高度变化需在 ±' + MAX_DELTA + ' 米内');
            if (bounds && (x >= bounds.W || y >= bounds.H)) throw Error('地形补丁中心超出地图范围 (' + x + ',' + y + ')');
            const key = x + ',' + y + ',' + radius;
            if (seen.has(key)) throw Error('地形补丁位置与半径重复 ' + key);
            seen.add(key);
            return Object.freeze({ x, y, radius, delta });
        }));
    }
    function apply(P: PatchTarget, raw: unknown): number {
        const patches = validate(raw, { W: P.W, H: P.H });
        if (!patches.length) return 0;
        const W = P.W, H = P.H, elev = P.elev;
        if (!elev || elev.length !== W * H) throw Error('地形补丁目标高程数组无效');
        let changed = 0;
        for (const p of patches) {
            const r = p.radius;
            const y0 = Math.max(0, Math.floor(p.y - r)), y1 = Math.min(H - 1, Math.ceil(p.y + r));
            const xStart = Math.floor(p.x - r), xEnd = Math.ceil(p.x + r);
            for (let y = y0; y <= y1; y++) {
                for (let xi = xStart; xi <= xEnd; xi++) {
                    const dx = xi - p.x, dy = y - p.y;
                    const d = Math.hypot(dx, dy);
                    if (d > r) continue;
                    const x = ((xi % W) + W) % W;
                    const weight = 0.5 * (1 + Math.cos(Math.PI * Math.min(1, d / r)));
                    const i = y * W + x;
                    const before = elev[i];
                    if (typeof before !== 'number' || !Number.isFinite(before)) throw Error('地形补丁遇到非有限高程');
                    const next = Math.max(-12000, Math.min(20000, before + p.delta * weight));
                    if (next !== before) { elev[i] = next; changed++; }
                }
            }
        }
        if (changed) {
            let min = Infinity, max = -Infinity;
            for (let i = 0; i < elev.length; i++) { const z = elev[i]; if (z < min) min = z; if (z > max) max = z; }
            P.minE = min; P.maxE = max;
        }
        return changed;
    }
    function applyProgram(P:PatchTarget, program:(...args:number[])=>number, seed:number) {
        const {W,H,elev}=P;
        if (!elev || elev.length!==W*H) throw Error('地形公式需要完整高程');
        let min=Infinity,max=-Infinity;
        for(let y=0,i=0;y<H;y++){
            const fy=(y+.5)/H;
            for(let x=0;x<W;x++,i++){
                const height=elev[i], delta=program(0,(x+.5)/W,fy,90-fy*180,height,seed);
                const next=Math.min(20000,Math.max(-12000,height+Math.min(MAX_DELTA,Math.max(-MAX_DELTA,delta))));
                elev[i]=next;
                min=Math.min(min,elev[i]);max=Math.max(max,elev[i]);
            }
        }
        P.minE=min; P.maxE=max;
    }
    Object.assign(G, { TerrainPatches: Object.freeze({ validate, apply, applyProgram, LIMITS: Object.freeze({ MAX_PATCHES, MAX_RADIUS, MAX_DELTA }) }) });
})(globalThis);
