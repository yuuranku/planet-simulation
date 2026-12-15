    if (inWorker) {
        const wasmUrl = new URL('../app/terrain-analysis.wasm?build=' + RESOURCE_BUILD, self.location.href);
        const loadWasm = async () => {
            const res = await fetch(wasmUrl);
            if (res && !res.ok) throw new Error('WASM HTTP ' + res.status);
            if (typeof WebAssembly.instantiateStreaming === 'function') {
                try { return await WebAssembly.instantiateStreaming(res && typeof res.clone === 'function' ? res.clone() : res); } catch (_) { }
            }
            if (!res || typeof res.arrayBuffer !== 'function') throw new Error('WASM 响应不可读');
            return await WebAssembly.instantiate(await res.arrayBuffer());
        };
        let nativeReady;
        self.onmessage = async ({ data }) => {
            try {
                nativeReady ??= loadWasm()
                    .then(({ instance }) => {
                        GWor.Hydro.bindPriorityFlood(instance);
                        GWor.AtlasCoastField.bind(instance);
                        if (GWor.Climate && GWor.Climate.bindBlur) GWor.Climate.bindBlur(instance);
                        if (GWor.Planet && GWor.Planet.bindResample) GWor.Planet.bindResample(instance);
                        if (GWor.Planet && GWor.Planet.bindErode) GWor.Planet.bindErode(instance);
                        if (GWor.Noise && GWor.Noise.bindCoastSD) GWor.Noise.bindCoastSD(instance);
                        if (GWor.Noise && GWor.Noise.bindCoastDt) GWor.Noise.bindCoastDt(instance);
                        if (GWor.Noise && GWor.Noise.bindCoastProx) GWor.Noise.bindCoastProx(instance);
                        if (GWor.Climate && GWor.Climate.bindAdvect) GWor.Climate.bindAdvect(instance);
                        if (GWor.Climate && GWor.Climate.bindCoastAdvect) GWor.Climate.bindCoastAdvect(instance);
                        if (GWor.Climate && GWor.Climate.bindTemperature) GWor.Climate.bindTemperature(instance);
                        if (GWor.Climate && GWor.Climate.bindPressure) GWor.Climate.bindPressure(instance);
                        if (GWor.Climate && GWor.Climate.bindWind) GWor.Climate.bindWind(instance);
                        if (GWor.Climate && GWor.Climate.bindItcz) GWor.Climate.bindItcz(instance);
                        if (GWor.Climate && GWor.Climate.bindPrecipEvap) GWor.Climate.bindPrecipEvap(instance);
                        if (GWor.Climate && GWor.Climate.bindPrecip) GWor.Climate.bindPrecip(instance);
                        if (GWor.Climate && GWor.Climate.bindChamfer) GWor.Climate.bindChamfer(instance);
                        if (GWor.Climate && GWor.Climate.bindNearestCoastLand) GWor.Climate.bindNearestCoastLand(instance);
                        if (GWor.Climate && GWor.Climate.bindCirculation) GWor.Climate.bindCirculation(instance);
                        if (GWor.Climate && GWor.Climate.bindMarineExposure) GWor.Climate.bindMarineExposure(instance);
                        if (GWor.Climate && GWor.Climate.bindWindMarine) GWor.Climate.bindWindMarine(instance);
                        if (GWor.Climate && GWor.Climate.bindOceanTransport) GWor.Climate.bindOceanTransport(instance);
                        if (GWor.Climate && GWor.Climate.bindTransientFetch) GWor.Climate.bindTransientFetch(instance);
                        if (GWor.Climate && GWor.Climate.bindSeasonalOnshore) GWor.Climate.bindSeasonalOnshore(instance);
                        if (GWor.Climate && GWor.Climate.bindSeasonalWater) GWor.Climate.bindSeasonalWater(instance);
                        if (GWor.Hydro.bindRunoff) GWor.Hydro.bindRunoff(instance);
                    });
                await nativeReady;
            }
            catch (error) {
                // WASM 加载失败时降级到 JS 兜底内核继续服务同一条消息，不再整条拒绝。
                GWor.Hydro?.bindPriorityFloodFallback?.();
                GWor.AtlasCoastField?.bindFallback?.();
                if (GWor.Climate && GWor.Climate.bindBlurFallback) GWor.Climate.bindBlurFallback();
                if (GWor.Planet && GWor.Planet.bindResampleFallback) GWor.Planet.bindResampleFallback();
                if (GWor.Planet && GWor.Planet.bindErodeFallback) GWor.Planet.bindErodeFallback();
                if (GWor.Noise && GWor.Noise.bindCoastSDFallback) GWor.Noise.bindCoastSDFallback();
                if (GWor.Noise && GWor.Noise.bindCoastDtFallback) GWor.Noise.bindCoastDtFallback();
                if (GWor.Noise && GWor.Noise.bindCoastProxFallback) GWor.Noise.bindCoastProxFallback();
                if (GWor.Climate && GWor.Climate.bindAdvectFallback) GWor.Climate.bindAdvectFallback();
                if (GWor.Climate && GWor.Climate.bindCoastAdvectFallback) GWor.Climate.bindCoastAdvectFallback();
                if (GWor.Climate && GWor.Climate.bindTemperatureFallback) GWor.Climate.bindTemperatureFallback();
                if (GWor.Climate && GWor.Climate.bindPressureFallback) GWor.Climate.bindPressureFallback();
                if (GWor.Climate && GWor.Climate.bindWindFallback) GWor.Climate.bindWindFallback();
                if (GWor.Climate && GWor.Climate.bindItczFallback) GWor.Climate.bindItczFallback();
                if (GWor.Climate && GWor.Climate.bindPrecipEvapFallback) GWor.Climate.bindPrecipEvapFallback();
                if (GWor.Climate && GWor.Climate.bindPrecipFallback) GWor.Climate.bindPrecipFallback();
                if (GWor.Climate && GWor.Climate.bindChamferFallback) GWor.Climate.bindChamferFallback();
                if (GWor.Climate && GWor.Climate.bindNearestCoastLandFallback) GWor.Climate.bindNearestCoastLandFallback();
                if (GWor.Climate && GWor.Climate.bindCirculationFallback) GWor.Climate.bindCirculationFallback();
                if (GWor.Climate && GWor.Climate.bindMarineExposureFallback) GWor.Climate.bindMarineExposureFallback();
                if (GWor.Climate && GWor.Climate.bindWindMarineFallback) GWor.Climate.bindWindMarineFallback();
                if (GWor.Climate && GWor.Climate.bindOceanTransportFallback) GWor.Climate.bindOceanTransportFallback();
                if (GWor.Climate && GWor.Climate.bindTransientFetchFallback) GWor.Climate.bindTransientFetchFallback();
                if (GWor.Climate && GWor.Climate.bindSeasonalOnshoreFallback) GWor.Climate.bindSeasonalOnshoreFallback();
                if (GWor.Climate && GWor.Climate.bindSeasonalWaterFallback) GWor.Climate.bindSeasonalWaterFallback();
                if (GWor.Hydro.bindRunoffFallback) GWor.Hydro.bindRunoffFallback();
                nativeReady = Promise.resolve();
            }
            handle(data, (m, t) => self.postMessage(m, t || []));
        };
    }
    else
        GWor.TerrainWorkerShim = { handle, _world: () => world, _populationDensityScale: populationDensityScale };
})();
