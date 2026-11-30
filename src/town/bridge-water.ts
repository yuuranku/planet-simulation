interface BridgeWaterSite {
    half: number;
    cell: number;
    fine?: { cf: number; nf: number; kind: Uint8Array; wd: Float32Array };
    seaAt(x: number, y: number): boolean;
    segDry(ax: number, ay: number, bx: number, by: number, buffer: number, step: number): boolean;
    fbil(field: Float32Array, x: number, y: number): number;
}

function bridgeAvoidsOpenWater(site: BridgeWaterSite, ax: number, ay: number, bx: number, by: number): boolean {
    const dx = bx - ax, dy = by - ay;
    const fine = site.fine;
    if (!fine) {
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (site.cell / 8)));
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            if (site.seaAt(ax + dx * t, ay + dy * t)) return false;
        }
        return true;
    }

    // 水域类别在半格处切换，水岸距离在整格内做双线性插值。
    const cuts = [0, 1];
    const cutAtGrid = (start: number, delta: number) => {
        if (delta === 0) return;
        const u = (start + site.half) / fine.cf;
        const v = u + delta / fine.cf;
        const low = Math.max(0, Math.ceil(Math.min(u, v) * 2));
        const high = Math.min(2 * (fine.nf - 1), Math.floor(Math.max(u, v) * 2));
        for (let i = low; i <= high; i++) {
            const t = (i / 2 - u) / (v - u);
            if (t > 0 && t < 1) cuts.push(t);
        }
        const far = (fine.nf - 1.0001 - u) / (v - u);
        if (far > 0 && far < 1) cuts.push(far);
    };
    cutAtGrid(ax, dx);
    cutAtGrid(ay, dy);
    cuts.sort((a, b) => a - b);
    const cellAt = (x: number) => Math.max(0, Math.min(fine.nf - 1, Math.round((x + site.half) / fine.cf)));
    const distanceAt = (t: number) => site.fbil(fine.wd, ax + dx * t, ay + dy * t);
    for (let i = 1; i < cuts.length; i++) {
        const from = cuts[i - 1], to = cuts[i];
        if (from === to) continue;
        const mid = (from + to) / 2;
        const kind = fine.kind[cellAt(ay + dy * mid) * fine.nf + cellAt(ax + dx * mid)];
        if (kind !== 1 && kind !== 2 && kind !== 4) continue;
        const a = distanceAt(from), m = distanceAt(mid), b = distanceAt(to);
        if (Math.min(a, m, b) < 0) return false;
        // 沿线的距离是二次函数。单独检查极小值，避免漏掉贴着湖岸的短水段。
        const quadratic = 2 * (a + b - 2 * m);
        if (quadratic <= 0) continue;
        const linear = b - a - quadratic;
        const minimum = -linear / (2 * quadratic);
        if (minimum > 0 && minimum < 1 && a + minimum * (linear + minimum * quadratic) < 0) return false;
    }
    return !site.seaAt(ax, ay) && !site.seaAt(bx, by);
}


function dryPocketBypass(site: BridgeWaterSite, ax: number, ay: number, bx: number, by: number): number[] | null {
    const dx = bx - ax, dy = by - ay, span = Math.hypot(dx, dy);
    if (span === 0 || span > site.cell) return null;
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const initial = Math.max(3, site.fine?.cf ?? 3);
    for (let shift = initial; shift <= site.cell; shift *= 2) {
        for (const side of [1, -1]) {
            const x = mx - side * dy / span * shift, y = my + side * dx / span * shift;
            if (site.segDry(ax, ay, x, y, 1.5, 0.75) && site.segDry(x, y, bx, by, 1.5, 0.75)) return [ax, ay, x, y, bx, by];
        }
    }
    return null;
}


interface WallOpening {
    x: number;
    y: number;
    ang: number;
    passageWidth: number;
}

function widthForWallOpening(gate: Pick<WallOpening, "x" | "y" | "ang">, crossing: WallOpening): number {
    const lateral = (crossing.y - gate.y) * Math.cos(gate.ang) - (crossing.x - gate.x) * Math.sin(gate.ang);
    const alignment = Math.max(0.45, Math.abs(Math.cos(crossing.ang - gate.ang)));
    return 2 * Math.abs(lateral) + crossing.passageWidth / alignment;
}
