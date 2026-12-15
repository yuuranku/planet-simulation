declare const coastCtx: any;
declare const req: any;
declare const createWithCoast: any;
    function create(world: any) {
        // Per-renderer coast context: snapshot generation-time warp/terrain registrations
        // from the default context, replay them into the new context, then this renderer's
        // version/scale/registries stay isolated instead of overwriting the globals.
        const coastCtx = G.Noise.createCoastContext();
        const Hg = world.Hy || {}, Pg = world.P || {}, inherit: any[] = [];
        for (const A of [Hg.lakeRel, Hg.lakeSoft, Hg.lakeView, Hg.dispElev, Pg.elev]) {
            if (!A)
                continue;
            const warp = G.Noise.coastWarpOf(A), policy = G.Noise.terrainPolicyOf(A), shore = G.Noise.surveyedShoreOf(A);
            if (warp || policy || shore)
                inherit.push([A, warp, policy, shore]);
        }
        const renderer: any = G.Noise.withCoastContext(coastCtx, () => {
            for (const [A, warp, policy, shore] of inherit) {
                if (warp)
                    G.Noise.setCoastWarp(A, warp.amp, warp.rough);
                if (policy)
                    G.Noise.bindTerrain(A, policy);
                if (shore)
                    G.Noise.bindSurveyedShore(A, shore);
            }
            return createWithCoast(world, coastCtx);
        });
        // 预热与覆盖层海岸裁剪必须在渲染器自己的海岸上下文里（默认上下文预热渲染器命中不到且易受他任务污染）
        renderer.withCoastContext = (fn: any) => G.Noise.withCoastContext(coastCtx, fn);
        renderer.warmCoastElev = (A: any, W: number, H: number, x: number, y: number) => G.Noise.withCoastContext(coastCtx, () => G.Noise.coastElev(1, 50, renderer.marineField || A, W, H, x, y));
        return renderer;
    }
