'use strict';

const LocalWorker = require('./core-worker.cjs');

// 观测真实子线程收到的任务，并在每个测试后恢复进程级浏览器接口。
module.exports = function regionalWorkers(t, sent) {
    const lanes = new Set();
    const descriptors = ['Worker', 'crossOriginIsolated', 'navigator'].map((k) => [
        k,
        Object.getOwnPropertyDescriptor(global, k)
    ]);
    t.after(() => {
        for (const [key, prior] of descriptors) {
            if (prior) Object.defineProperty(global, key, prior);
            else delete global[key];
        }
    });
    global.Worker = class extends LocalWorker {
        constructor(...args) {
            super(...args);
            lanes.add(this);
        }
        postMessage(data) {
            sent(data);
            super.postMessage(data);
        }
        terminate() {
            lanes.delete(this);
            return super.terminate();
        }
    };
    Object.defineProperty(global, 'navigator', { value: { hardwareConcurrency: 8 }, configurable: true });
    return lanes;
};
