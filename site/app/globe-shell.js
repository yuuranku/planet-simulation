/* 球体页跟随工作台的黑色 / 白色界面：读外层引擎页的 html[data-theme]，切换时同步。 */
(() => {
    'use strict';
    const root = document.documentElement;
    let source = null;
    try {
        source = window.parent !== window ? window.parent.document.documentElement : null;
    }
    catch (_) { }
    function read() {
        let theme = source && source.dataset.theme;
        if (!theme) {
            try {
                theme = localStorage.getItem('atlas-theme');
            }
            catch (_) { }
        }
        root.dataset.theme = theme === 'light' ? 'light' : 'dark';
    }
    read();
    let observer = null;
    if (source) {
        observer = new MutationObserver(read);
        observer.observe(source, { attributes: true, attributeFilter: ['data-theme'] });
        const cleanup = () => {
            if (observer) {
                observer.disconnect();
                observer = null;
            }
        };
        window.addEventListener('pagehide', cleanup);
        window.addEventListener('unload', cleanup);
    }
    window.addEventListener('storage', event => { if (event.key === 'atlas-theme')
        read(); });
})();
