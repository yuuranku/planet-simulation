"use strict";
(() => {
    const android = Boolean(window.AndroidDownload);
    const compactPortrait = matchMedia("(orientation: portrait) and (max-width: 820px)");
    const compactLandscape = matchMedia("(orientation: landscape) and (max-height: 540px)");
    const pixelRatio = (desktopMaximum = 2) => {
        const limit = android ? Math.min(desktopMaximum, 1.25,
            Math.max(1, Math.sqrt(480000 / Math.max(1, innerWidth * innerHeight)))) : desktopMaximum;
        return Math.min(limit, window.devicePixelRatio || 1);
    };
    const navigationTiming = (reducedMotion) => {
        const instant = android || reducedMotion;
        return {
            gateClose: instant ? 0 : 180,
            gateOpen: instant ? 0 : 220,
            workspaceSlide: instant ? 0 : 230,
            preload: 0,
        };
    };
    function oncePerFrame(callback) {
        let pending = false;
        let latest;
        return (...args) => {
            latest = args;
            if (pending)
                return;
            pending = true;
            requestAnimationFrame(() => {
                pending = false;
                callback(...latest);
            });
        };
    }
    window.AtlasViewport = { android, compactPortrait, compactLandscape, pixelRatio, navigationTiming, oncePerFrame };
    if (android)
        document.documentElement.classList.add("atlas-android");
})();
