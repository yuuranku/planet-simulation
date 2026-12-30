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
                        const tryBind = (mod, fn, fb) => {
                            if (!mod || typeof mod[fn] !== 'function') return;
                            try {
                                mod[fn](instance);
                            } catch (_) {
                                if (typeof mod[fb] === 'function') mod[fb]();
                            }
                        };
                        tryBind(GWor.Hydro, 'bindPriorityFlood', 'bindPriorityFloodFallback');
                        tryBind(GWor.AtlasCoastField, 'bind', 'bindFallback');
                        tryBind(GWor.Climate, 'bindBlur', 'bindBlurFallback');
                        tryBind(GWor.Planet, 'bindResample', 'bindResampleFallback');
                        tryBind(GWor.Planet, 'bindErode', 'bindErodeFallback');
                        tryBind(GWor.Noise, 'bindCoastSD', 'bindCoastSDFallback');
                        tryBind(GWor.Noise, 'bindCoastDt', 'bindCoastDtFallback');
                        tryBind(GWor.Noise, 'bindCoastProx', 'bindCoastProxFallback');
                        tryBind(GWor.Climate, 'bindAdvect', 'bindAdvectFallback');
                        tryBind(GWor.Climate, 'bindCoastAdvect', 'bindCoastAdvectFallback');
                        tryBind(GWor.Climate, 'bindTemperature', 'bindTemperatureFallback');
                        tryBind(GWor.Climate, 'bindPressure', 'bindPressureFallback');
                        tryBind(GWor.Climate, 'bindWind', 'bindWindFallback');
                        tryBind(GWor.Climate, 'bindItcz', 'bindItczFallback');
                        tryBind(GWor.Climate, 'bindPrecipEvap', 'bindPrecipEvapFallback');
                        tryBind(GWor.Climate, 'bindPrecip', 'bindPrecipFallback');
                        tryBind(GWor.Climate, 'bindChamfer', 'bindChamferFallback');
                        tryBind(GWor.Climate, 'bindNearestCoastLand', 'bindNearestCoastLandFallback');
                        tryBind(GWor.Climate, 'bindCirculation', 'bindCirculationFallback');
                        tryBind(GWor.Climate, 'bindMarineExposure', 'bindMarineExposureFallback');
                        tryBind(GWor.Climate, 'bindWindMarine', 'bindWindMarineFallback');
                        tryBind(GWor.Climate, 'bindOceanTransport', 'bindOceanTransportFallback');
                        tryBind(GWor.Climate, 'bindTransientFetch', 'bindTransientFetchFallback');
                        tryBind(GWor.Climate, 'bindSeasonalOnshore', 'bindSeasonalOnshoreFallback');
                        tryBind(GWor.Climate, 'bindSeasonalWater', 'bindSeasonalWaterFallback');
                        tryBind(GWor.Hydro, 'bindRunoff', 'bindRunoffFallback');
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
            try {
                handle(data, (m, t) => self.postMessage(m, t || []));
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                const id = data && typeof data === 'object' ? data.id : undefined;
                const reqType = data && typeof data === 'object' ? data.type : undefined;
                self.postMessage({ type: 'error', id, requestType: reqType, message: msg, stack: err instanceof Error ? String(err.stack || msg) : msg });
            }
        };
    }
    else
        GWor.TerrainWorkerShim = { handle, _world: () => world, _populationDensityScale: populationDensityScale };
})();
