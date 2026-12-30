interface DistributionZone {
    x: number;
    y: number;
    n: number;
    d: number;
    el: number;
    a: number;
    /** 在世界的原始物种库或资源库中的位置。 */
    c: number;
    itemId: string;
    name: string;
    value: number;
    ink: string;
}
interface DistributionLabelWorld {
    P: { W: number };
    Hc?: {
        regionF: ArrayLike<number>;
        Pol?: {
            human?: {
                economy: {
                    foodProduction: ArrayLike<number>;
                    farmGain?: ArrayLike<number>;
                    farmWorks?: Record<number, string[]>;
                };
            };
        };
        R: { nR: number; center: ArrayLike<number>; cells: ArrayLike<number> };
    };
    cfg: { speciesLibraries?: PlanetSpecies[]; resourceLibraries?: ResourceItem[] };
}
declare var DistributionLabels: {
    zones(world: DistributionLabelWorld, view: DistributionView & { topic: string }): DistributionZone[];
};
(function (G: typeof globalThis) {
    // R.center 已由地区生成器选为最靠近质心的区内格。细网格海岸有偏移，
    // 只在对应的四个细格里找实际着色位置，避免把标记放在邻区或海里。
    function point(hc: NonNullable<DistributionLabelWorld['Hc']>, w: number, r: number) {
        const i = hc.R.center[r],
            x = (i * 2) % w,
            y = Math.floor((i * 2) / w) * 2;
        for (let j = 0; j < 4; j++) {
            const px = x + (j & 1),
                py = y + (j >> 1);
            if (hc.regionF[py * w + px] === r) return { x: px + 0.5, y: py + 0.5 };
        }
        return;
    }

    // 以终年粮食账排名，单独保留工程和奇观实际增加的产量。
    function harvestZones(hc: NonNullable<DistributionLabelWorld['Hc']>, w: number) {
        const economy = hc.Pol?.human?.economy;
        const result: DistributionZone[] = [];
        if (!economy) return result;
        const candidates = Array.from({ length: hc.R.nR }, (_, i) => i + 1).filter(
            (r) => economy.foodProduction[r] > 0
        );
        for (const improved of [true, false]) {
            const outputs = improved ? economy.farmGain : economy.foodProduction;
            if (!outputs) continue;
            candidates.sort((a, b) => outputs[b] - outputs[a]);
            const limit = improved ? 12 : 24;
            let placed = 0;
            for (const r of candidates.slice(0, Math.max(1, Math.ceil(candidates.length * 0.1)))) {
                if (!(outputs[r] > 0) || placed >= limit) break;
                const p = point(hc, w, r);
                if (
                    !p ||
                    result.some((z) => {
                        const dx = Math.abs(z.x - p.x);
                        return Math.hypot(Math.min(dx, w - dx), z.y - p.y) < w / 35;
                    })
                )
                    continue;
                result.push({
                    ...p,
                    n: hc.R.cells[r],
                    d: w / 108,
                    el: 1,
                    a: 0,
                    c: -1,
                    itemId: 'wheat',
                    value: outputs[r],
                    name: improved ? economy.farmWorks?.[r]?.[0] || '农田增产' : '高产粮区',
                    ink: improved ? '#1b7957' : '#995617'
                });
                placed++;
            }
        }
        return result;
    }
    type Peak = { x: number; y: number; cells: number; mark: DistributionMark };
    function zones(world: DistributionLabelWorld, view: DistributionView & { topic: string }): DistributionZone[] {
        const selected = !!view.distributionIds?.length;
        const topic =
            view.topic === 'resources'
                ? 'resources'
                : view.topic === 'species' && selected
                  ? view.distributionLayer
                  : undefined;
        const hc = world.Hc;
        if (!hc) return [];
        if (topic === 'resources' && view.balanceLayer && view.balanceTrade === 'impact') {
            const id = view.distributionIds?.[0] ?? '';
            const change = ResourceBalance.change(world, view.balanceLayer, id);
            const result: DistributionZone[] = [];
            for (let r = 1; r <= hc.R.nR; r++) {
                const delta = change(r);
                if (delta === undefined || Math.abs(delta) < 1e-6) continue;
                const p = point(hc, world.P.W, r);
                if (!p) continue;
                const value = delta * 100;
                const amount = Math.abs(value);
                result.push({
                    ...p,
                    n: hc.R.cells[r],
                    d: world.P.W / 108,
                    el: 1,
                    a: 0,
                    c: -1,
                    itemId: id,
                    value,
                    name: (value > 0 ? '+' : '−') + (amount < 0.01 ? '<0.01' : amount.toFixed(amount < 0.1 ? 2 : 1)),
                    ink: value > 0 ? '#07635d' : '#993e2a'
                });
            }
            return result.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
        }
        if (view.topic === 'agri' || (view.balanceLayer === 'needs' && view.distributionIds?.[0] === 'food'))
            return harvestZones(hc, world.P.W);
        if (!topic || view.balanceLayer) return [];
        const items = topic === 'resources' ? world.cfg.resourceLibraries : world.cfg.speciesLibraries;
        if (!items?.length) return [];
        const w = world.P.W;
        // 每个物品、每个经纬分区仅留一个候选。并列时优先面积大的地区。
        const peaks = new Map<string, Map<number, Peak>>();
        // 采掘产区用实际露头标记。盐田等非采掘产区仍可显示同一物品的普通富集印。
        const mined = new Map<number, Set<string>>();
        if (topic === 'resources') {
            const { products, regionId } = DistributionAtlas.mines(world);
            products.forEach((ids, k) => {
                if (!ids) return;
                const region = regionId[k];
                let local = mined.get(region);
                if (!local) mined.set(region, (local = new Set()));
                for (const id of ids) local.add(id);
            });
        }
        for (let r = 1; r <= hc.R.nR; r++) {
            const p = point(hc, w, r);
            if (!p) continue;
            const marks = G.DistributionAtlas.query(world, topic, r, view.distributionIds, view.distributionMatch);
            const slot = Math.floor((p.x * 32) / w) + 32 * Math.floor((p.y * 32) / w);
            const cells = hc.R.cells[r];
            for (const mark of marks) {
                if (!(mark.value > 0) || mined.get(r)?.has(mark.id)) continue;
                let grid = peaks.get(mark.id);
                if (!grid) peaks.set(mark.id, (grid = new Map()));
                const current = grid.get(slot);
                if (
                    !current ||
                    mark.value > current.mark.value ||
                    (mark.value === current.mark.value && cells > current.cells)
                )
                    grid.set(slot, { ...p, cells, mark });
            }
        }
        const groups = items.flatMap(({ id }, c) => {
            const grid = peaks.get(id);
            if (!grid) return [];
            const ranked = Array.from(grid.values()).sort((a, b) => b.mark.value - a.mark.value || b.cells - a.cells);
            const threshold = ranked[0].mark.value * (selected ? 0.65 : 0.8);
            return [{ c, ranked: ranked.filter((p) => p.mark.value >= threshold), next: 0 }];
        });
        // 先给候选较少的物品留位置，再轮流补充多个富集中心。
        groups.sort((a, b) => a.ranked.length - b.ranked.length || b.ranked[0].mark.value - a.ranked[0].mark.value);
        const result: DistributionZone[] = [];
        for (let pass = 0; pass < (selected ? 6 : 2); pass++) {
            for (const g of groups) {
                while (g.next < g.ranked.length) {
                    const { x, y, cells, mark } = g.ranked[g.next++];
                    if (
                        result.some((z) => {
                            const dx = Math.abs(z.x - x);
                            const gap = w / (g.c === z.c ? 10 : 45);
                            return Math.min(dx, w - dx) ** 2 + (y - z.y) ** 2 < gap ** 2;
                        })
                    )
                        continue;
                    const ink = 'rgb(' + mark.color.map((v) => Math.round(v * 0.5)).join(',') + ')';
                    result.push({
                        x,
                        y,
                        n: cells,
                        d: w / 108,
                        el: 1,
                        a: 0,
                        c: g.c,
                        itemId: mark.id,
                        name: mark.label,
                        value: mark.value,
                        ink
                    });
                    if (result.length === 72) return result;
                    break;
                }
            }
        }
        return result;
    }
    G.DistributionLabels = { zones };
})(globalThis);
