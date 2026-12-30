'use strict';

const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

// 用真实线程运行浏览器的计算入口，只把脚本加载和消息事件接到 Node。
if (!isMainThread) {
    global.self = global;
    global.name = workerData.name;
    global.location = { search: workerData.search };
    global.postMessage = (data) => parentPort.postMessage(data);
    global.importScripts = (file) => require('../../site/engine/core/' + file.split('?')[0]);
    importScripts(workerData.file);
    parentPort.on('message', (data) => global.onmessage({ data }));
} else {
    module.exports = class LocalWorker extends Worker {
        constructor(url, { name }) {
            const script = new URL(url, 'http://localhost/');
            super(__filename, { workerData: { name, search: script.search, file: script.pathname.slice(1) } });
            this.on('message', (data) => this.onmessage?.({ data }));
            this.on('error', (error) => this.onerror?.({ message: error.message, preventDefault() {} }));
        }
    };
}
