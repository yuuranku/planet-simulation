"use strict";
declare const Hydro: any;
declare const AtlasCoastField: any;
declare const Noise: any;
declare const Timeline: any;
(() => {
  // terrain-analysis/src/kernel.ts
  var BufferSlot = {
    Terrain: 0,
    FineLakes: 1,
    Water: 2,
    Lake: 3,
    WaterComponents: 4,
    LandComponents: 5
  };
  interface TerrainAnalysisInput {
    W: number;
    H: number;
    terrain: ArrayLike<number>;
    fineLakes?: ArrayLike<number> | null;
  }
  class TerrainPrepError extends Error {}
  function normalizeFineLakes(fineLakes: ArrayLike<number> | null | undefined): Uint8Array | null {
    if (!fineLakes) return null;
    const out = new Uint8Array(fineLakes.length);
    for (let i = 0; i < fineLakes.length; i++) {
      out[i] = fineLakes[i] !== 0 ? 1 : 0;
    }
    return out;
  }
  function analyzeTerrain(instance: WebAssembly.Instance, { W, H, terrain, fineLakes }: TerrainAnalysisInput) {
    const cells = W * H;
    if (!Number.isSafeInteger(W) || !Number.isSafeInteger(H) || W <= 0 || H <= 0 || !Number.isSafeInteger(cells) || terrain.length !== cells) {
      throw new Error("\u5730\u5F62\u7F51\u683C\u5C3A\u5BF8\u65E0\u6548");
    }
    if (fineLakes && fineLakes.length !== cells * 4) throw new Error("\u6E56\u6CCA\u7F51\u683C\u5C3A\u5BF8\u4E0E\u5730\u5F62\u4E0D\u4E00\u81F4");
    const { memory, terrain_prepare, terrain_buffer, terrain_analyze } = instance.exports;
    if (!(memory instanceof WebAssembly.Memory)
      || typeof terrain_prepare !== "function"
      || typeof terrain_buffer !== "function"
      || typeof terrain_analyze !== "function") {
      throw new TerrainPrepError("地形分析 WASM 导出接口不完整");
    }
    const prepare = terrain_prepare as (w: number, h: number, hasFineLakes: number) => number;
    const bufferOf = terrain_buffer as (slot: number) => number;
    const analyze = terrain_analyze as () => number;
    if (!prepare(W, H, Number(Boolean(fineLakes)))) throw new TerrainPrepError("\u65E0\u6CD5\u5206\u914D\u5730\u5F62\u5206\u6790\u7F51\u683C");
    new Float32Array(memory.buffer, bufferOf(BufferSlot.Terrain) >>> 0, cells).set(terrain);
    if (fineLakes) {
      const normalized = normalizeFineLakes(fineLakes)!;
      new Uint8Array(memory.buffer, bufferOf(BufferSlot.FineLakes) >>> 0, normalized.length).set(normalized);
    }
    const statsOffset = analyze() >>> 0;
    const buffer = memory.buffer;
    const [ocean, landN, lakeN, nLand] = new Uint32Array(buffer, statsOffset, 4);
    return {
      water: new Uint8Array(buffer, bufferOf(BufferSlot.Water) >>> 0, cells).slice(),
      lake: new Uint8Array(buffer, bufferOf(BufferSlot.Lake) >>> 0, cells).slice(),
      ocean,
      comp: new Int32Array(buffer, bufferOf(BufferSlot.WaterComponents) >>> 0, cells).slice(),
      landN,
      lakeN,
      landComp: new Int32Array(buffer, bufferOf(BufferSlot.LandComponents) >>> 0, cells).slice(),
      nLand,
      landFrac: landN / cells
    };
  }

  // JS 兜底：lib.rs 的直译，行优先种子保证连通编号与 Rust 版一致。
  function analyzeTerrainJs({ W, H, terrain, fineLakes }: TerrainAnalysisInput) {
    const cells = W * H;
    if (!Number.isSafeInteger(W) || !Number.isSafeInteger(H) || W <= 0 || H <= 0 || !Number.isSafeInteger(cells) || terrain.length !== cells) {
      throw new Error("地形网格尺寸无效");
    }
    if (fineLakes && fineLakes.length !== cells * 4) throw new Error("地形网格尺寸与地形不一");
    const lake = new Uint8Array(cells);
    if (fineLakes) {
      const fineStride = W * 2;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const top = y * 2 * fineStride + x * 2;
          const count = (fineLakes[top] !== 0 ? 1 : 0) + (fineLakes[top + 1] !== 0 ? 1 : 0) + (fineLakes[top + fineStride] !== 0 ? 1 : 0) + (fineLakes[top + fineStride + 1] !== 0 ? 1 : 0);
          lake[y * W + x] = count >= 2 ? 1 : 0;
        }
      }
    }
    const water = new Uint8Array(cells);
    let landN = 0;
    for (let i = 0; i < cells; i++) {
      water[i] = terrain[i] <= 0 || lake[i] !== 0 ? 1 : 0;
      if (water[i] === 0) landN++;
    }
    function components(target: number, land8: boolean) {
      const labels = new Int32Array(cells);
      const stack: number[] = [];
      let componentsCount = 0, largest = 0, largestSize = 0;
      for (let seed = 0; seed < cells; seed++) {
        if (water[seed] !== target || labels[seed] !== 0) continue;
        componentsCount++;
        labels[seed] = componentsCount;
        stack.push(seed);
        let size = 0;
        while (stack.length) {
          const cell = stack.pop()!;
          if (!land8 && lake[cell] === 0) size++;
          const x = cell % W;
          const east = x + 1 === W ? cell - x : cell + 1;
          const west = x === 0 ? cell + W - 1 : cell - 1;
          const visit = (neighbor: number) => {
            if (water[neighbor] === target && labels[neighbor] === 0) {
              labels[neighbor] = componentsCount;
              stack.push(neighbor);
            }
          };
          visit(east);
          visit(west);
          if (cell + W < cells) {
            visit(cell + W);
            if (land8) { visit(east + W); visit(west + W); }
          }
          if (cell >= W) {
            visit(cell - W);
            if (land8) { visit(east - W); visit(west - W); }
          }
        }
        if (size > largestSize) { largestSize = size; largest = componentsCount; }
      }
      return { count: componentsCount, largest, labels };
    }
    const waterRes = components(1, false);
    const ocean = waterRes.largest;
    const landRes = components(0, true);
    if (!fineLakes) {
      for (let i = 0; i < cells; i++) lake[i] = waterRes.labels[i] !== 0 && waterRes.labels[i] !== ocean ? 1 : 0;
    }
    let lakeN = 0;
    for (let i = 0; i < cells; i++) lakeN += lake[i];
    return {
      water,
      lake,
      ocean,
      comp: waterRes.labels,
      landN,
      lakeN,
      landComp: landRes.labels,
      nLand: landRes.count,
      landFrac: landN / cells
    };
  }

  // terrain-analysis/src/client.ts
  var script = document.currentScript;
  if (!(script instanceof HTMLScriptElement)) throw new Error("\u5730\u5F62\u5206\u6790\u811A\u672C\u5730\u5740\u4E0D\u53EF\u7528");
  var scriptUrl = new URL(script.src);
  var wasmUrl = new URL("terrain-analysis.wasm", scriptUrl);
  var workerUrl = new URL("creation-analysis-worker.js", scriptUrl);
  wasmUrl.search = workerUrl.search = scriptUrl.search;
  var loading;
  var runtime: any;
  var fallback = false;
  var trapMapTa: WeakMap<object, Set<() => void>> = ((globalThis as any).__atlasWasmTraps ||= new WeakMap());
  function registerTrapTa(ex: object | null | undefined, fb: () => void) {
    if (!ex || typeof ex !== "object") return;
    let set = trapMapTa.get(ex);
    if (!set) trapMapTa.set(ex, set = new Set());
    set.add(fb);
  }
  function poisonExportsTa(ex: object | null | undefined, fb: () => void) {
    const set = ex && trapMapTa.get(ex);
    if (set) {
      trapMapTa.delete(ex);
      for (const fn of set) try { fn(); } catch (_) { }
    }
    fb();
  }
  async function loadWasmTa(url: URL) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`\u5730\u5F62\u5206\u6790\u6A21\u5757\u52A0\u8F7D\u5931\u8D25\uFF08${response.status}\uFF09`);
    if (typeof WebAssembly.instantiateStreaming === "function") {
      try {
        return await WebAssembly.instantiateStreaming(response.clone());
      } catch (_) { /* 非 application/wasm MIME 时回退 arrayBuffer 实例化 */ }
    }
    return await WebAssembly.instantiate(await response.arrayBuffer());
  }
  function ready() {
    loading ??= (async () => {
      try {
        const loaded = await loadWasmTa(wasmUrl);
        const ex = loaded.instance.exports;
        if (!ex['memory'] || ['terrain_prepare','terrain_buffer','terrain_analyze'].some(n => typeof ex[n] !== 'function'))
          throw new Error("地形分析模块版本不匹配");
        if (typeof Hydro !== "undefined" && Hydro.bindPriorityFlood) Hydro.bindPriorityFlood(loaded.instance);
        if (typeof AtlasCoastField !== "undefined" && AtlasCoastField.bind) AtlasCoastField.bind(loaded.instance);
        if (typeof Noise !== "undefined" && Noise.bindCoastSD) Noise.bindCoastSD(loaded.instance);
        if (typeof Noise !== "undefined" && Noise.bindCoastDt) Noise.bindCoastDt(loaded.instance);
        if (typeof Noise !== "undefined" && Noise.bindCoastProx) Noise.bindCoastProx(loaded.instance);
        if (typeof Hydro !== "undefined" && Hydro.bindRunoff) Hydro.bindRunoff(loaded.instance);
        if (typeof Timeline !== "undefined" && Timeline.bindGradient) Timeline.bindGradient(loaded.instance);
        registerTrapTa(ex, () => { if (runtime?.instance?.exports === ex) markFallback(false); });
        runtime = loaded;
        fallback = false;
      } catch (_error: unknown) {
        // WASM 初次加载失败时降级到 JS 兜底并通知未绑定模块，继续服务。
        markFallback(true);
      }
    })();
    return loading;
  }
  function getRuntime() {
    if (!runtime) throw new Error("\u5730\u5F62\u5206\u6790\u6A21\u5757\u5C1A\u672A\u5C31\u7EEA");
    return runtime;
  }
  function validateAnalysisInput({ W, H, terrain, fineLakes }: TerrainAnalysisInput) {
    const cells = W * H;
    if (!Number.isSafeInteger(W) || !Number.isSafeInteger(H) || W <= 0 || H <= 0 || !Number.isSafeInteger(cells) || !terrain || terrain.length !== cells) {
      throw new Error("\u5730\u5F62\u7F51\u683C\u5C3A\u5BF8\u65E0\u6548");
    }
    if (fineLakes && fineLakes.length !== cells * 4) throw new Error("\u6E56\u6CCA\u7F51\u683C\u5C3A\u5BF8\u4E0E\u5730\u5F62\u4E0D\u4E00\u81F4");
  }
  function markFallback(bindSubFallbacks = false) {
    fallback = true;
    runtime = undefined;
    if (!bindSubFallbacks) return;
    if (typeof Hydro !== "undefined" && Hydro.bindPriorityFloodFallback) Hydro.bindPriorityFloodFallback();
    if (typeof Noise !== "undefined" && Noise.bindCoastSDFallback) Noise.bindCoastSDFallback();
    if (typeof Noise !== "undefined" && Noise.bindCoastDtFallback) Noise.bindCoastDtFallback();
    if (typeof Noise !== "undefined" && Noise.bindCoastProxFallback) Noise.bindCoastProxFallback();
    if (typeof Hydro !== "undefined" && Hydro.bindRunoffFallback) Hydro.bindRunoffFallback();
    if (typeof Timeline !== "undefined" && Timeline.bindGradientFallback) Timeline.bindGradientFallback();
    if (typeof AtlasCoastField !== "undefined" && AtlasCoastField.bindFallback) AtlasCoastField.bindFallback();
  }
  function analyze(input: TerrainAnalysisInput) {
    validateAnalysisInput(input);
    if (fallback) return analyzeTerrainJs(input);
    const active = getRuntime();
    try {
      return analyzeTerrain(active.instance, input);
    } catch (e) {
      // prepare 拒绝分配（如超限尺寸）不是 WASM trap，不得连坐熔断同实例其余内核。
      if (e instanceof TerrainPrepError) throw e;
      poisonExportsTa(active.instance?.exports, () => { if (runtime === active) markFallback(false); });
      return analyzeTerrainJs(input);
    }
  }
  function runJsFallback(input: TerrainAnalysisInput, onSuccess: (analysis: unknown) => void, onError: (error: Error) => void, defaultMsg?: string) {
    let analysis: unknown;
    try {
      analysis = analyzeTerrainJs(input);
    } catch (e: unknown) {
      onError(defaultMsg ? new Error(defaultMsg) : (e instanceof Error ? e : new Error(String(e))));
      return;
    }
    onSuccess(analysis);
  }
  interface PooledTask {
    seq: number;
    cancelled: boolean;
    input: TerrainAnalysisInput;
    onSuccess: (analysis: unknown) => void;
    onError: (error: Error) => void;
  }
  let pooledWorker: Worker | null = null;
  let pooledSeq = 0;
  let inFlightTask: PooledTask | null = null;
  let inFlightTimer: ReturnType<typeof setTimeout> | null = null;
  let queuedTask: PooledTask | null = null;
  let consecutiveWorkerFailures = 0;

  function clearInFlightTimer() {
    if (inFlightTimer !== null) {
      clearTimeout(inFlightTimer);
      inFlightTimer = null;
    }
  }

  function terminatePooledWorkerOnly() {
    clearInFlightTimer();
    if (pooledWorker) {
      try { pooledWorker.terminate(); } catch { /* 忽略已停止 Worker */ }
      pooledWorker = null;
    }
  }

  function disposeWorker() {
    clearInFlightTimer();
    if (inFlightTask) {
      inFlightTask.cancelled = true;
      inFlightTask = null;
    }
    if (queuedTask) {
      queuedTask.cancelled = true;
      queuedTask = null;
    }
    terminatePooledWorkerOnly();
  }

  function noteWorkerFailure(task: PooledTask | null, fallbackMsg?: string) {
    terminatePooledWorkerOnly();
    inFlightTask = null;
    consecutiveWorkerFailures++;
    // 仅连续失败达到 2 次后才永久降级到主线程 JS，偶发瞬时异常仅本次兜底并重建 Worker。
    if (consecutiveWorkerFailures >= 2) markFallback(false);
    try {
      if (task && !task.cancelled) {
        runJsFallback(task.input, task.onSuccess, task.onError, fallbackMsg);
      }
    } finally {
      drainQueuedTask();
    }
  }

  function drainQueuedTask() {
    if (inFlightTask || !queuedTask) return;
    const next = queuedTask;
    queuedTask = null;
    if (next.cancelled) return;
    if (fallback) {
      Promise.resolve().then(() => {
        if (!next.cancelled) runJsFallback(next.input, next.onSuccess, next.onError);
      });
      return;
    }
    dispatchTask(next);
  }

  function ensurePooledWorker(): Worker {
    if (pooledWorker) return pooledWorker;
    const worker = new Worker(workerUrl);
    worker.onmessage = ({ data }: { data: { ok?: boolean; seq?: number; analysis?: unknown; fatal?: boolean; error?: string } }) => {
      const task = inFlightTask;
      if (!task || (data.seq !== undefined && data.seq !== task.seq)) return;
      clearInFlightTimer();
      inFlightTask = null;
      if (data.ok === true) {
        consecutiveWorkerFailures = 0;
        try {
          if (!task.cancelled) task.onSuccess(data.analysis);
        } finally {
          drainQueuedTask();
        }
      } else if (data.fatal === true) {
        try {
          if (!task.cancelled) task.onError(new Error(data.error || "\u5730\u5F62\u5206\u6790\u5931\u8D25"));
        } finally {
          drainQueuedTask();
        }
      } else {
        noteWorkerFailure(task);
      }
    };
    worker.onerror = (event) => {
      noteWorkerFailure(inFlightTask, event.message || "\u5730\u5F62\u5206\u6790\u8FDB\u7A0B\u65E0\u6CD5\u8FD0\u884C");
    };
    worker.onmessageerror = () => {
      const task = inFlightTask;
      terminatePooledWorkerOnly();
      inFlightTask = null;
      try {
        if (task && !task.cancelled) {
          task.onError(new Error("\u5730\u5F62\u5206\u6790\u7ED3\u679C\u65E0\u6548"));
        }
      } finally {
        drainQueuedTask();
      }
    };
    pooledWorker = worker;
    return worker;
  }

  function dispatchTask(task: PooledTask) {
    try {
      const normalizedInput: TerrainAnalysisInput = task.input.fineLakes
        ? { ...task.input, fineLakes: normalizeFineLakes(task.input.fineLakes) }
        : task.input;
      const request = { seq: task.seq, module: getRuntime().module, input: normalizedInput };
      const worker = ensurePooledWorker();
      inFlightTask = task;
      clearInFlightTimer();
      inFlightTimer = setTimeout(() => {
        if (inFlightTask === task) {
          noteWorkerFailure(task, "\u5730\u5F62\u5206\u6790\u8D85\u65F6");
        }
      }, 30000);
      worker.postMessage(request);
    } catch (_error: unknown) {
      terminatePooledWorkerOnly();
      inFlightTask = null;
      consecutiveWorkerFailures++;
      if (consecutiveWorkerFailures >= 2) markFallback(false);
      Promise.resolve().then(() => {
        try {
          if (!task.cancelled) runJsFallback(task.input, task.onSuccess, task.onError);
        } finally {
          drainQueuedTask();
        }
      });
    }
  }

  function start(input: TerrainAnalysisInput, onSuccess: (analysis: unknown) => void, onError: (error: Error) => void) {
    if (fallback) {
      let cancelled = false;
      Promise.resolve().then(() => {
        if (cancelled) return;
        runJsFallback(input, onSuccess, onError);
      });
      return { terminate() { cancelled = true; } };
    }
    const seq = ++pooledSeq;
    if (inFlightTask) inFlightTask.cancelled = true;
    if (queuedTask) queuedTask.cancelled = true;
    const task: PooledTask = { seq, cancelled: false, input, onSuccess, onError };
    if (inFlightTask) {
      // 单飞 + 1 槽覆盖待发：避免连续改地形时向 Worker 队列疯狂拷贝巨型高程数组。
      queuedTask = task;
    } else {
      dispatchTask(task);
    }
    // 取消句柄仅作废当前任务而不销毁常驻 Worker，保留 WASM 实例与线性内存复用；会话结束时由 disposeWorker 释放。
    return {
      terminate() {
        task.cancelled = true;
        if (queuedTask === task) queuedTask = null;
      }
    };
  }
  var terrainAnalysis = { ready, analyze, start, disposeWorker };
  Object.assign(globalThis, { TerrainAnalysis: terrainAnalysis });
})();
