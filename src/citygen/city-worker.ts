/* Generation runs off the main thread so the page stays responsive. */
declare function importScripts(...urls: string[]): void;
interface Window {
    WorldAtlasCitySite?: any;
    WorldAtlasCities?: any;
}
Object.assign(self, { window: self });
importScripts('city-era.js?build=1705-fix8', 'city-character.js?build=1705-fix8', 'city-detail.js?build=1705-fix8', 'city-site-libs.js?build=1705-fix8', 'city-site.js?build=1705-fix8');
self.onmessage = (event: MessageEvent): void => {
    const { id, recipe, siteContext, seed, grid } = event.data;
    try {
        const started = Date.now();
        const generated = self.WorldAtlasCitySite.generate(recipe, siteContext, { seed });
        const cityPlan = self.WorldAtlasCities.plan(generated, { grid });
        self.postMessage({ id, generated, cityPlan, generatorId: self.WorldAtlasCitySite.generatorId, ms: Date.now() - started });
    }
    catch (error: unknown) {
        const msg = error && typeof error === 'object' && 'message' in error && (error as { message?: unknown }).message
            ? (error as { message?: unknown }).message
            : String(error);
        self.postMessage({ id, error: msg });
    }
};
