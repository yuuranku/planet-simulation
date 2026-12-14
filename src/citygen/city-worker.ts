/* Generation runs off the main thread so the page stays responsive. */
declare function importScripts(...urls: string[]): void;
interface Window {
    WorldAtlasCitySite?: any;
    WorldAtlasCities?: any;
}
(self as any).window = self;
importScripts('city-era.js', 'city-character.js', 'city-detail.js', 'city-site-libs.js', 'city-site.js');
self.onmessage = (event: any): void => {
    const { id, recipe, siteContext, seed, grid } = event.data;
    try {
        const started = Date.now();
        const generated = self.WorldAtlasCitySite.generate(recipe, siteContext, { seed });
        const cityPlan = self.WorldAtlasCities.plan(generated, { grid });
        self.postMessage({ id, generated, cityPlan, generatorId: self.WorldAtlasCitySite.generatorId, ms: Date.now() - started });
    }
    catch (error: any) {
        self.postMessage({ id, error: error && error.message || String(error) });
    }
};
