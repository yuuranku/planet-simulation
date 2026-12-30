/* 手机横屏（安卓 App）：按屏幕高度计算界面缩放 --z，并标记原生应用界面。
   放在 <head> 里最先执行，避免首帧以原尺寸闪一下。 */
interface Window {
    uiZoom?: any;
    __androidBack?: (keepTimeline?: boolean) => boolean;
    Home?: any;
}
(function () {
    'use strict';
    var root = document.documentElement;
    var LAND = matchMedia('(orientation: landscape) and (max-height: 540px)');
    // 以 530px 的屏幕高度为“原尺寸”；412 高 ≈ 0.78，360 高 ≈ 0.68
    function fit() {
        var z = Math.max(0.66, Math.min(0.86, (window.innerHeight || 412) / 530));
        root.style.setProperty('--z', z.toFixed(3));
        root.classList.toggle('m-land', LAND.matches);
    }
    fit();
    addEventListener('resize', fit);
    if (LAND.addEventListener)
        LAND.addEventListener('change', fit);
    // 元素的有效缩放（地图之外的界面层被 CSS zoom 缩小时，用它把屏幕坐标换回布局坐标）
    window.uiZoom = function (el: (Element & { currentCSSZoom?: number }) | null) { return (el && el.currentCSSZoom) || 1; };
    // ---- 安卓返回键：关掉最上层的东西；都关了就回首页；已在首页返回 false（由原生层处理退出） ----
    window.__androidBack = function (keepTimeline?: boolean) {
        var $ = function (id: string): HTMLElement | null { return document.getElementById(id); };
        var vis = function (id: string) { var e = $(id); return !!e && !e.hidden; };
        var tap = function (el: Element | null) { if (el instanceof HTMLElement) {
            el.click();
            return true;
        } return false; };
        var dialog: HTMLDialogElement | null = document.querySelector('dialog[open]');
        if (dialog) {
            if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
            return true;
        }
        var ed = document.querySelector('.name-editor') as (Element & { _cancelRename?: () => void }) | null;
        if (ed) {
            if (typeof ed._cancelRename === 'function') ed._cancelRename();
            else ed.remove();
            return true;
        }
        const desk = (window as Window & {LibDesk?: {isOpen():boolean; close():void}}).LibDesk;
        if (desk?.isOpen()) {
            desk.close();
            return true;
        }
        if (vis('rollDialog')) {
            var rollDlg = $('rollDialog')!;
            return tap(rollDlg.querySelector('[data-close], .x, button[data-act="cancel"]')) || ((rollDlg.hidden = true), true);
        }
        if (vis('wonderListsModal')) {
            var wlModal = $('wonderListsModal')!;
            return tap(wlModal.querySelector('[data-close], .x')) || ((wlModal.hidden = true), true);
        }
        if (vis('poiCard')) {
            var poiCard = $('poiCard')!;
            return tap(poiCard.querySelector('[data-close], .x')) || ((poiCard.hidden = true), true);
        }
        if (vis('tlFeedAll')) {
            var tlFeedAll = $('tlFeedAll')!;
            return tap(tlFeedAll.querySelector('[data-close], .x')) || ((tlFeedAll.hidden = true), true);
        }
        if (vis('stModal')) {
            var stModal = $('stModal')!;
            tap(stModal.querySelector('[data-r="0"], [data-start="cancel"]'));
            return true;
        }
        if (vis('libModal')) {
            var libModal = $('libModal')!;
            return tap(libModal.querySelector('[data-lm-close]')) || ((libModal.hidden = true), true);
        }
        if (vis('wizard'))
            return tap($('wizClose'));
        if (vis('relPage'))
            return tap($('relBack'));
        if (vis('libPage'))
            return tap($('libBack'));
        if (vis('globeWrap')) {
            try {
                var gf = $('globeFrame') as HTMLIFrameElement | null;
                var gd = gf?.contentDocument, sb = gd?.getElementById('globe-sidebar');
                if (gd && sb && !sb.hidden)
                    return tap(gd.querySelector('[data-globe-sidebar-close]'));
            }
            catch (_e) { /* */ }
            return tap(document.querySelector('[data-tool=globe]'));
        }
        if (vis('cityGenBox'))
            return tap($('cityGenClose'));
        if (vis('townBox'))
            return tap($('townBox')?.querySelector('[data-act=close]') || null);
        if (vis('menu')) {
            $('menu')!.hidden = true;
            return true;
        }
        if (vis('results')) {
            $('results')!.hidden = true;
            return true;
        }
        if (vis('tip')) {
            $('tip')!.hidden = true;
            return true;
        }
        var ev: any = (window as any).Evidence;
        if (ev && ev.isOpen) {
            ev.toggle(false);
            return true;
        }
        if (vis('stylePanel'))
            return tap(document.querySelector('[data-tool=style]'));
        if (vis('tipPanel'))
            return tap(document.querySelector('[data-tool=hover]'));
        var ps = ['layerPanel', 'infoPanel', 'savedPanel'];
        for (var i = 0; i < ps.length; i++)
            if (vis(ps[i]))
                return tap($(ps[i])?.querySelector('[data-close]') || null);
        if (vis('tlRiver'))
            return tap($('tlRiverX'));
        if (vis('tlPower'))
            return tap($('tlPowerBtn')) || (($('tlPower')!.hidden = true), true);
        if (vis('militaryPanel'))
            return tap($('militaryPanel')?.querySelector('[data-military-close]') || null);
        if (vis('personPanel'))
            return tap($('personPanel')?.querySelector('[data-person-close]') || null);
        if (vis('tlFocus'))
            return tap($('tlFocus')?.querySelector('[data-act=x]') || null);
        if (vis('tlCity'))
            return tap($('tlCity')?.querySelector('[data-act=x]') || null);
        if (vis('tlProv'))
            return tap($('tlProv')?.querySelector('[data-act=x]') || null);
        if (vis('tlDj'))
            return tap($('tlDj')?.querySelector('[data-act=x]') || null);
        if (vis('tlRel'))
            return tap($('tlRel')?.querySelector('[data-act=x]') || null);
        if (vis('tlDrawer'))
            return tap($('tlDrawerX'));
        if (!keepTimeline && vis('timeline'))
            return tap($('tlClose'));
        var app: any = window.app;
        if (vis('detailInfo'))
            return tap($('detailInfoClose'));
        if (app && app.map && app.map.detail && app.map.detail.active) {
            app.map.detail.exit();
            return true;
        }
        if (app && app.tool)
            return tap(document.querySelector('[data-tool=' + app.tool + ']'));
        if (window.parent !== window || vis('progress'))
            return false;
        if (!vis('home') && window.Home && window.Home.show) {
            window.Home.show();
            return true;
        }
        return false;
    };
    // 原生层注入 AndroidDownload；文件导出统一由 /native-download.js 接管。
    if (window.AndroidDownload)
        root.classList.add('m-app');
})();
