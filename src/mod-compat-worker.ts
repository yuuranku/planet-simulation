import { run } from './mod-compat';
(function (root: typeof globalThis) {
    'use strict';
    // The same offline bundle is also loaded by the Node checker.
    if (typeof document === 'undefined' && typeof root.postMessage === 'function') {
        root.onmessage = async (event: MessageEvent<Parameters<typeof run>[0]>) => {
            try {
                const value = await run(event.data);
                root.postMessage({ ok: true, value });
            } catch (error) {
                root.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
            }
        };
    } else Object.assign(root, { ModCompat: Object.freeze({ run }) });
})(globalThis);
