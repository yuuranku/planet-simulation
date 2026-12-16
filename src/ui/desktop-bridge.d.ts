// Windows WebView2 宿主注入的桌面桥接接口（只在桌面客户端加载时存在，网页与移动端不注入）。
interface DesktopDraftWebview {
    postMessage(message: string): void;
}

interface Window {
    __planetDesktopHost?: boolean;
    __planetDesktopHasUnsavedChanges?: () => boolean;
    __planetDesktopIsExporting?: () => boolean;
    __planetDesktopIsSavingWorld?: () => boolean;
    __planetDesktopSaveDraft?: (requestId: string) => void;
    chrome?: { webview?: DesktopDraftWebview };
}
