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
    if (source) {
        const observer = new MutationObserver(read);
        observer.observe(source, { attributes: true, attributeFilter: ['data-theme'] });
        window.addEventListener('pagehide', event => { if (!event.persisted) observer.disconnect(); });
    }
    window.addEventListener('pageshow', event => { if (event.persisted) read(); });
    window.addEventListener('storage', event => { if (event.key === 'atlas-theme')
        read(); });
})();
