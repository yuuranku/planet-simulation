/* Generation runs off the main thread so the page stays responsive. */
declare function importScripts(...urls: string[]): void;
interface CitySiteModule {
    generatorId: string;
    generate(recipe: unknown, siteContext: unknown, options: { seed: unknown }): unknown;
}
interface CitiesPlanModule {
    plan(generated: unknown, options: { grid: unknown }): unknown;
}
interface CityWorkerGlobals {
    PlanetMods?: { run(stage: string, args: object): void };
    WorldAtlasCitySite: CitySiteModule;
    WorldAtlasCities: CitiesPlanModule;
}
function isCityWorkerGlobals(s: unknown): s is CityWorkerGlobals {
    return typeof s === 'object' && s !== null && 'WorldAtlasCitySite' in s && 'WorldAtlasCities' in s;
}
Object.assign(self, { window: self });
importScripts('city-era.js?build=1711-fix12', 'city-character.js?build=1711-fix12', 'city-detail.js?build=1711-fix12', 'city-site-libs.js?build=1711-fix12', 'city-site.js?build=1711-fix12');
self.onmessage = (event: MessageEvent): void => {
    const { id, recipe, siteContext, seed, grid } = event.data;
    try {
        if (!isCityWorkerGlobals(self))
            throw new Error('City generator globals unavailable');
        const started = Date.now();
        self.PlanetMods?.run('city.prepare', { recipe, siteContext, seed, grid });
        const generated = self.WorldAtlasCitySite.generate(recipe, siteContext, { seed });
        self.PlanetMods?.run('city.site', { generated, grid });
        const cityPlan = self.WorldAtlasCities.plan(generated, { grid });
        self.PlanetMods?.run('city.plan', { generated, cityPlan, grid });
        self.postMessage({ id, generated, cityPlan, generatorId: self.WorldAtlasCitySite.generatorId, ms: Date.now() - started });
    }
    catch (error: unknown) {
        const msg = error && typeof error === 'object' && 'message' in error && (error as { message?: unknown }).message
            ? (error as { message?: unknown }).message
            : String(error);
        self.postMessage({ id, error: msg });
    }
};
