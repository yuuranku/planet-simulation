/* Generation runs off the main thread so the page stays responsive. */
declare function importScripts(...urls: string[]): void;
interface CitySiteWorkerApi {
    generatorId: string;
    generate(recipe: unknown, siteContext: unknown, options: { seed: unknown }): unknown;
}
interface CityPlanWorkerApi {
    plan(generated: unknown, options: { grid: unknown }): unknown;
}
Object.assign(self, { window: self });
importScripts('city-era.js?build=1705-fix10', 'city-character.js?build=1705-fix10', 'city-detail.js?build=1705-fix10', 'city-site-libs.js?build=1705-fix10', 'city-site.js?build=1705-fix10');
self.onmessage = (event: MessageEvent): void => {
    const { id, recipe, siteContext, seed, grid } = event.data;
    try {
        const started = Date.now();
        const citySite = Reflect.get(self, 'WorldAtlasCitySite') as CitySiteWorkerApi | undefined;
        const cities = Reflect.get(self, 'WorldAtlasCities') as CityPlanWorkerApi | undefined;
        if (!citySite || !cities) throw new Error('城图脚本未加载');
        const generated = citySite.generate(recipe, siteContext, { seed });
        const cityPlan = cities.plan(generated, { grid });
        self.postMessage({ id, generated, cityPlan, generatorId: citySite.generatorId, ms: Date.now() - started });
    }
    catch (error: unknown) {
        const msg = error && typeof error === 'object' && 'message' in error && (error as { message?: unknown }).message
            ? (error as { message?: unknown }).message
            : String(error);
        self.postMessage({ id, error: msg });
    }
};
