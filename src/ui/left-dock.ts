/* 左栏收起 / 展开：记住上次的选择；快捷键 \ */
(function () {
    'use strict';
    var KEY = 'terrain-left-hide';
    var btn = document.createElement('button');
    btn.className = 'left-dock';
    btn.type = 'button';
    btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>';
    var hide = false;
    function homeOn() { var h = document.getElementById('home'); return !!h && !h.hidden; }
    function apply() { var on = homeOn(); document.body.classList.toggle('home-on', on); document.body.classList.toggle('left-hide', hide && !on); }
    function set(h: boolean) {
        hide = h;
        apply();
        btn.title = h ? '展开左侧栏（\\）' : '收起左侧栏，地图铺满（\\）';
        btn.setAttribute('aria-label', btn.title);
        try {
            localStorage.setItem(KEY, h ? '1' : '0');
        }
        catch (e: any) { /* */ }
        window.dispatchEvent(new Event('resize'));
    }
    btn.addEventListener('click', function () { set(!hide); });
    addEventListener('keydown', function (e) {
        if (e.key !== '\\' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing || e.keyCode === 229)
            return;
        if (window.parent !== window || document.querySelector('dialog[open]') || document.body.classList.contains('ed-on'))
            return;
        var t: any = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))
            return;
        btn.click();
    });
    // 首页打开时不收起、不显示开关
    function syncHome() { var was = document.body.classList.contains('left-hide'); apply(); if (was !== document.body.classList.contains('left-hide'))
        window.dispatchEvent(new Event('resize')); }
    function init() {
        document.body.appendChild(btn);
        var saved = false;
        try {
            saved = localStorage.getItem(KEY) === '1';
        }
        catch (e: any) { /* */ }
        set(saved);
        var h = document.getElementById('home');
        if (h) {
            new MutationObserver(syncHome).observe(h, { attributes: true, attributeFilter: ['hidden'] });
            syncHome();
        }
    }
    if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', init);
    else
        init();
})();
/* 左上搜索栏与星球卡单独收起 / 展开：记住上次的选择 */
(function () {
    'use strict';
    var KEY = 'terrain-top-min';
    function nameNow() { var w = document.getElementById('worldName'); var t = w && w.textContent.trim(); return t && t !== '尚未推演' ? t : '搜索'; }
    function set(m: boolean) {
        document.body.classList.toggle('top-min', m);
        var n = document.getElementById('topExpandName');
        if (n)
            n.textContent = nameNow();
        try {
            localStorage.setItem(KEY, m ? '1' : '0');
        }
        catch (e: any) { /* */ }
    }
    function init() {
        var mi = document.getElementById('topMin'), ex = document.getElementById('topExpand');
        if (!mi || !ex)
            return;
        mi.addEventListener('click', function () { var r = document.getElementById('results'); if (r)
            r.hidden = true; set(true); });
        ex.addEventListener('click', function () { set(false); var q = document.getElementById('q'); if (q && matchMedia('(pointer: fine)').matches)
            q.focus(); });
        var w = document.getElementById('worldName');
        if (w)
            new MutationObserver(function () { var n = document.getElementById('topExpandName'); if (n)
                n.textContent = nameNow(); }).observe(w, { childList: true, characterData: true, subtree: true });
        var saved = false;
        try {
            saved = localStorage.getItem(KEY) === '1';
        }
        catch (e: any) { /* */ }
        set(saved);
    }
    if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', init);
    else
        init();
})();
