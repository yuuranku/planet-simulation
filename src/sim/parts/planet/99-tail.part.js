    const hypotheticalTectonics = (cfg, elev, progress) => procedural(cfg, progress, elev);
    G.Planet = { build: buildPl, buildFromOutline, grid: gridPl, upsample, downsample, hypotheticalTectonics, erodeConstrained: erode, bindResample, bindResampleFallback, bindErode, bindErodeFallback };
})(typeof self !== 'undefined' ? self : this);
