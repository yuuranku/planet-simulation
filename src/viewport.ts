interface AtlasNavigationTiming {
    readonly gateClose: number;
    readonly gateOpen: number;
    readonly workspaceSlide: number;
    readonly preload: number;
}

interface AtlasViewportSettings {
    readonly android: boolean;
    readonly mobile: boolean;
    readonly lowMemory: boolean;
    readonly constrained: boolean;
    readonly cpuCores: number;
    readonly compactPortrait: MediaQueryList;
    readonly compactLandscape: MediaQueryList;
    readonly pixelRatio: (desktopMaximum?: number) => number;
    readonly navigationTiming: (reducedMotion: boolean) => AtlasNavigationTiming;
    readonly oncePerFrame: <T extends unknown[]>(callback: (...args: T) => void) => (...args: T) => void;
}

interface Window {
    readonly AndroidDownload?: object;
    AtlasViewport: AtlasViewportSettings;
}

(() => {
    const android = Boolean(window.AndroidDownload);
    const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
    const platform = typeof navigator !== "undefined" ? navigator.platform || "" : "";
    const maxTouch = typeof navigator !== "undefined" ? navigator.maxTouchPoints || 0 : 0;
    const coarseTouch =
        typeof matchMedia === "function" && matchMedia("(hover: none) and (pointer: coarse)").matches;
    // 统一识别 Android App、手机/平板浏览器（含 iPadOS 桌面伪装与触控屏移动设备），绝不误伤 Windows/Mac 桌面机。
    const mobile =
        android ||
        /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua) ||
        (platform === "MacIntel" && maxTouch > 1) ||
        coarseTouch;
    const rawMemory =
        typeof navigator !== "undefined"
            ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
            : undefined;
    // Safari/Firefox 不暴露 deviceMemory，仅在明确报告 <=4GB 时判定为低内存端。
    const lowMemory = typeof rawMemory === "number" && Number.isFinite(rawMemory) && rawMemory <= 4;
    const constrained = android || mobile || lowMemory;
    const rawCores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency : 4;
    const cpuCores =
        typeof rawCores === "number" && Number.isFinite(rawCores) && rawCores >= 1 ? Math.floor(rawCores) : 4;
    const compactPortrait = matchMedia("(orientation: portrait) and (max-width: 820px)");
    const compactLandscape = matchMedia("(orientation: landscape) and (max-height: 540px)");
    const pixelRatio = (desktopMaximum = 2) => {
        const limit = android
            ? Math.min(desktopMaximum, 1.25, Math.max(1, Math.sqrt(480000 / Math.max(1, innerWidth * innerHeight))))
            : mobile
              ? Math.min(desktopMaximum, 1.5, Math.max(1, Math.sqrt(960000 / Math.max(1, innerWidth * innerHeight))))
              : desktopMaximum;
        return Math.min(limit, window.devicePixelRatio || 1);
    };
    const navigationTiming = (reducedMotion: boolean): AtlasNavigationTiming => {
        const instant = android || reducedMotion;
        return {
            gateClose: instant ? 0 : 180,
            gateOpen: instant ? 0 : 220,
            workspaceSlide: instant ? 0 : 230,
            preload: 0,
        };
    };
    function oncePerFrame<T extends unknown[]>(callback: (...args: T) => void) {
        let pending = false;
        let latest: T;
        return (...args: T) => {
            latest = args;
            if (pending) return;
            pending = true;
            requestAnimationFrame(() => {
                pending = false;
                callback(...latest);
            });
        };
    }

    window.AtlasViewport = {
        android,
        mobile,
        lowMemory,
        constrained,
        cpuCores,
        compactPortrait,
        compactLandscape,
        pixelRatio,
        navigationTiming,
        oncePerFrame,
    };
    if (android) document.documentElement.classList.add("atlas-android");
})();
