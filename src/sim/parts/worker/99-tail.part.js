    if (inWorker) {
        const wasmUrl = new URL('../app/terrain-analysis.wasm?build=' + RESOURCE_BUILD, self.location.href);
        let nativeReady;
        self.onmessage = async ({ data }) => {
            try {
                nativeReady ??= WebAssembly.instantiateStreaming(fetch(wasmUrl))
                    .then(({ instance }) => {
                        G.Hydro.bindPriorityFlood(instance);
                        G.AtlasCoastField.bind(instance);
                        if (G.Climate && G.Climate.bindBlur) G.Climate.bindBlur(instance);
                        if (G.Planet && G.Planet.bindResample) G.Planet.bindResample(instance);
                        if (G.Planet && G.Planet.bindErode) G.Planet.bindErode(instance);
                        if (G.Noise && G.Noise.bindCoastSD) G.Noise.bindCoastSD(instance);
                        if (G.Noise && G.Noise.bindCoastDt) G.Noise.bindCoastDt(instance);
                        if (G.Noise && G.Noise.bindCoastProx) G.Noise.bindCoastProx(instance);
                        if (G.Climate && G.Climate.bindAdvect) G.Climate.bindAdvect(instance);
                        if (G.Climate && G.Climate.bindCoastAdvect) G.Climate.bindCoastAdvect(instance);
                        if (G.Climate && G.Climate.bindTemperature) G.Climate.bindTemperature(instance);
                        if (G.Climate && G.Climate.bindPressure) G.Climate.bindPressure(instance);
                        if (G.Climate && G.Climate.bindWind) G.Climate.bindWind(instance);
                        if (G.Climate && G.Climate.bindItcz) G.Climate.bindItcz(instance);
                        if (G.Climate && G.Climate.bindPrecipEvap) G.Climate.bindPrecipEvap(instance);
                        if (G.Climate && G.Climate.bindPrecip) G.Climate.bindPrecip(instance);
                        if (G.Climate && G.Climate.bindChamfer) G.Climate.bindChamfer(instance);
                        if (G.Climate && G.Climate.bindNearestCoastLand) G.Climate.bindNearestCoastLand(instance);
                        if (G.Climate && G.Climate.bindCirculation) G.Climate.bindCirculation(instance);
                        if (G.Climate && G.Climate.bindMarineExposure) G.Climate.bindMarineExposure(instance);
                        if (G.Climate && G.Climate.bindWindMarine) G.Climate.bindWindMarine(instance);
                        if (G.Climate && G.Climate.bindOceanTransport) G.Climate.bindOceanTransport(instance);
                        if (G.Climate && G.Climate.bindTransientFetch) G.Climate.bindTransientFetch(instance);
                        if (G.Climate && G.Climate.bindSeasonalOnshore) G.Climate.bindSeasonalOnshore(instance);
                        if (G.Climate && G.Climate.bindSeasonalWater) G.Climate.bindSeasonalWater(instance);
                        if (G.Hydro.bindRunoff) G.Hydro.bindRunoff(instance);
                    });
                await nativeReady;
            }
            catch (error) {
                // WASM 加载失败时降级到 JS 兜底内核继续服务同一条消息，不再整条拒绝。
                G.Hydro.bindPriorityFloodFallback();
                G.AtlasCoastField.bindFallback();
                if (G.Climate && G.Climate.bindBlurFallback) G.Climate.bindBlurFallback();
                if (G.Planet && G.Planet.bindResampleFallback) G.Planet.bindResampleFallback();
                if (G.Planet && G.Planet.bindErodeFallback) G.Planet.bindErodeFallback();
                if (G.Noise && G.Noise.bindCoastSDFallback) G.Noise.bindCoastSDFallback();
                if (G.Noise && G.Noise.bindCoastDtFallback) G.Noise.bindCoastDtFallback();
                if (G.Noise && G.Noise.bindCoastProxFallback) G.Noise.bindCoastProxFallback();
                if (G.Climate && G.Climate.bindAdvectFallback) G.Climate.bindAdvectFallback();
                if (G.Climate && G.Climate.bindCoastAdvectFallback) G.Climate.bindCoastAdvectFallback();
                if (G.Climate && G.Climate.bindTemperatureFallback) G.Climate.bindTemperatureFallback();
                if (G.Climate && G.Climate.bindPressureFallback) G.Climate.bindPressureFallback();
                if (G.Climate && G.Climate.bindWindFallback) G.Climate.bindWindFallback();
                if (G.Climate && G.Climate.bindItczFallback) G.Climate.bindItczFallback();
                if (G.Climate && G.Climate.bindPrecipEvapFallback) G.Climate.bindPrecipEvapFallback();
                if (G.Climate && G.Climate.bindPrecipFallback) G.Climate.bindPrecipFallback();
                if (G.Climate && G.Climate.bindChamferFallback) G.Climate.bindChamferFallback();
                if (G.Climate && G.Climate.bindNearestCoastLandFallback) G.Climate.bindNearestCoastLandFallback();
                if (G.Climate && G.Climate.bindCirculationFallback) G.Climate.bindCirculationFallback();
                if (G.Climate && G.Climate.bindMarineExposureFallback) G.Climate.bindMarineExposureFallback();
                if (G.Climate && G.Climate.bindWindMarineFallback) G.Climate.bindWindMarineFallback();
                if (G.Climate && G.Climate.bindOceanTransportFallback) G.Climate.bindOceanTransportFallback();
                if (G.Climate && G.Climate.bindTransientFetchFallback) G.Climate.bindTransientFetchFallback();
                if (G.Climate && G.Climate.bindSeasonalOnshoreFallback) G.Climate.bindSeasonalOnshoreFallback();
                if (G.Climate && G.Climate.bindSeasonalWaterFallback) G.Climate.bindSeasonalWaterFallback();
                if (G.Hydro.bindRunoffFallback) G.Hydro.bindRunoffFallback();
                nativeReady = Promise.resolve();
            }
            handle(data, (m, t) => self.postMessage(m, t || []));
        };
    }
    else
        G.TerrainWorkerShim = { handle, _world: () => world, _populationDensityScale: populationDensityScale };
})();
