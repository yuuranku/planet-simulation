// Loaded before the first explicit script in this document or classic Worker.
(function (G: typeof globalThis) {
    'use strict';
    const marker = /\/__mods\/([a-f0-9]{64})\//.exec(location.pathname);
    if (!marker) throw new Error('代码入口必须通过模组管理器启动');
    const root = new URL(location.pathname.slice(0, marker.index + marker[0].length), location.origin);
    function resolveAsset(id: string, path: string) {
        if (
            !/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(id) ||
            id.length > 64 ||
            typeof path !== 'string' ||
            !path ||
            path !== path.normalize('NFC') ||
            /[\p{Cs}\uFEFF]/u.test(path) ||
            path.split('/').some((v) => !v || v === '.' || v === '..') ||
            /[%\\?#:\p{Cc}]/u.test(path)
        )
            throw Error('模组资源路径无效');
        return new URL('mods/' + id + '/' + path.split('/').map(encodeURIComponent).join('/'), root).href;
    }
    Object.defineProperty(G, 'PlanetMods', {
        value: Object.freeze({ apiVersion: '3.0.0', mountId: marker[1], resolveAsset })
    });
})(globalThis);
