/* 原始地图资源独立保存；世界设置只引用内容摘要。 */
(function (G) {
    'use strict';
    const hashPattern = /^[a-f0-9]{64}$/;
    function open() {
        return G.WorldStore.openDb('planet-world-assets-1.4.3', 1, 'assets', { blockedMessage: '地图资源库被其他页面占用', errorMessage: '无法打开地图资源库' });
    }
    async function digest(value) {
        const bytes = value instanceof Blob ? await value.arrayBuffer() : value;
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
    }
    async function transaction(mode, operation) {
        const db = await open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('assets', mode), request = operation(tx.objectStore('assets'));
            tx.oncomplete = () => resolve(request.result);
            tx.onerror = tx.onabort = () => reject(tx.error || new Error('地图资源读写失败'));
        });
    }
    async function put(file, expectedHash) {
        if (!(file instanceof Blob) || !file.size || file.size > 128 * 1024 * 1024)
            throw new Error('原始地图必须为 128 MB 以内的非空文件');
        const hash = await digest(file);
        if (expectedHash && hash !== expectedHash)
            throw new Error('原始地图校验失败，文件内容与保存时不一致');
        const mime = file.type || 'image/png';
        const stored = file.type ? file : new Blob([file], { type: mime });
        await transaction('readwrite', store => store.put(stored, hash));
        return { hash, name: String(file.name || '地图.png').slice(0, 200), mime, byteLength: file.size };
    }
    async function get(hash) {
        if (!hashPattern.test(hash || ''))
            throw new Error('原始地图摘要无效');
        const file = await transaction('readonly', store => store.get(hash));
        if (!(file instanceof Blob))
            throw new Error('缺少原始地图，请导入包含原图的世界文件');
        if (await digest(file) !== hash)
            throw new Error('原始地图已损坏，请重新导入世界文件');
        return file;
    }
    async function del(hash) {
        if (!hashPattern.test(hash || '')) return false;
        await transaction('readwrite', store => store.delete(hash));
        return true;
    }
    async function listHashes() {
        const db = await open();
        return new Promise((resolve, reject) => {
            const request = db.transaction('assets', 'readonly').objectStore('assets').getAllKeys();
            request.onsuccess = () => resolve(request.result.map(String));
            request.onerror = () => reject(request.error || new Error('地图资源枚举失败'));
        });
    }
    G.WorldAssets = { put, get, digest, del, listHashes };
})(window);
