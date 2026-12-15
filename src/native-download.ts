(() => {
  'use strict';

  interface DownloadBridge {
    open(token: string, filename: string, type: string): void;
    write(token: string, data: string): boolean;
    finish(token: string): boolean;
    abort(token: string): void;
  }

  interface DownloadWindow extends Window {
    AndroidDownload: DownloadBridge;
    __atlasSaveBlob(url: string, filename: string): Promise<void>;
    __atlasCancelSave(token: string): boolean;
    __atlasWriteSave(token: string): Promise<void>;
  }

  const pageWindow = window as unknown as DownloadWindow;
  const topWindow = pageWindow.top as DownloadWindow;
  const bridge = pageWindow.AndroidDownload;
  const chunkSize = 196608;
  const stringChunkSize = 8192;

  // The app shell and editor are same-origin. Keep pending blobs in the top frame.
  if (pageWindow === topWindow) {
    const pending = new Map<string, Blob>();
    topWindow.__atlasSaveBlob = async (url, filename) => {
      try {
        const blob = await (await fetch(url)).blob();
        const token = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
        pending.set(token, blob);
        bridge.open(token, filename || '下载文件', blob.type || 'application/octet-stream');
      } catch (error) {
        alert('无法读取待导出的文件：' + (error instanceof Error ? error.message : String(error)));
      }
    };
    topWindow.__atlasCancelSave = token => pending.delete(token);
    topWindow.__atlasWriteSave = async token => {
      const blob = pending.get(token);
      if (!blob) {
        bridge.abort(token);
        alert('页面已刷新，待导出的文件已失效，请重新导出。');
        return;
      }
      try {
        // Bounded chunks avoid sending a complete world archive as one bridge string.
        for (let offset = 0; offset < blob.size; offset += chunkSize) {
          const bytes = new Uint8Array(await blob.slice(offset, offset + chunkSize).arrayBuffer());
          let binary = '';
          for (let i = 0; i < bytes.length; i += stringChunkSize) {
            binary += String.fromCharCode(...bytes.subarray(i, i + stringChunkSize));
          }
          if (!bridge.write(token, btoa(binary))) throw new Error('写入失败');
        }
        if (!bridge.finish(token)) throw new Error('保存失败');
      } catch (error) {
        bridge.abort(token);
        alert('导出失败：' + (error instanceof Error ? error.message : String(error)));
      } finally {
        pending.delete(token);
      }
    };
  }

  const originalClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && this.href.startsWith('blob:')) {
      void topWindow.__atlasSaveBlob(this.href, this.download);
      return;
    }
    originalClick.call(this);
  };
})();
