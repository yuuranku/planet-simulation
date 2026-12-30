if (window.top === window) location.replace('../' + location.hash);
else {
    // 主程序与通信桥本身也可能加载失败，须在第一条依赖执行前开始监听。
    const report = event => {
        const script = event.target instanceof HTMLScriptElement;
        const src = script ? event.target.src : event.filename;
        if (!src || !src.startsWith(location.origin + '/')) return;
        const file = new URL(src).pathname.split('/').pop();
        const reason = script ? '加载失败' : '执行出错' + (event.lineno ? '（第 ' + event.lineno + ' 行）' : '');
        parent.postMessage({
            channel: 'daylight-atlas', type: 'error', context: 'boot',
            message: '启动失败，' + file + ' ' + reason + '。请重试。'
        }, location.origin);
        removeEventListener('error', report, true);
    };
    addEventListener('error', report, true);
    document.addEventListener('DOMContentLoaded', () => removeEventListener('error', report, true), { once: true });
}
