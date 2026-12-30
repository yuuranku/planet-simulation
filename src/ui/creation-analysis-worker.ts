"use strict";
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
  interface AnalysisWorkerExports {
    memory: WebAssembly.Memory;
    terrain_prepare(w: number, h: number, hasFineLakes: number): number;
    terrain_buffer(slot: number): number;
    terrain_analyze(): number;
  }
  interface AnalysisWorkerInput {
    W: number;
    H: number;
    terrain: ArrayLike<number>;
    fineLakes?: ArrayLike<number> | null;
  }
  function getExports(instance: WebAssembly.Instance): AnalysisWorkerExports {
    const ex = instance.exports;
    const mem = ex['memory'];
    const prep = ex['terrain_prepare'];
    const buf = ex['terrain_buffer'];
    const run = ex['terrain_analyze'];
    if (!(mem instanceof WebAssembly.Memory) || typeof prep !== "function" || typeof buf !== "function" || typeof run !== "function") {
      throw new Error("\u5730\u5F62\u5206\u6790\u6A21\u5757\u7248\u672C\u4E0D\u5339\u914D");
    }
    return {
      memory: mem,
      terrain_prepare: (w, h, f) => Number(prep(w, h, f)),
      terrain_buffer: (s) => Number(buf(s)),
      terrain_analyze: () => Number(run()),
    };
  }
  class AnalysisFatalError extends Error {}
  function analyzeTerrain(instance: WebAssembly.Instance, { W, H, terrain, fineLakes }: AnalysisWorkerInput) {
    const cells = W * H;
    if (!Number.isSafeInteger(W) || !Number.isSafeInteger(H) || W <= 0 || H <= 0 || !Number.isSafeInteger(cells) || terrain.length !== cells) {
      throw new AnalysisFatalError("\u5730\u5F62\u7F51\u683C\u5C3A\u5BF8\u65E0\u6548");
    }
    if (fineLakes && fineLakes.length !== cells * 4) throw new AnalysisFatalError("\u6E56\u6CCA\u7F51\u683C\u5C3A\u5BF8\u4E0E\u5730\u5F62\u4E0D\u4E00\u81F4");
    const { memory, terrain_prepare, terrain_buffer, terrain_analyze } = getExports(instance);
    if (!terrain_prepare(W, H, Number(Boolean(fineLakes)))) throw new AnalysisFatalError("\u65E0\u6CD5\u5206\u914D\u5730\u5F62\u5206\u6790\u7F51\u683C");
    new Float32Array(memory.buffer, terrain_buffer(BufferSlot.Terrain) >>> 0, cells).set(terrain);
    if (fineLakes) {
      new Uint8Array(memory.buffer, terrain_buffer(BufferSlot.FineLakes) >>> 0, fineLakes.length).set(fineLakes);
    }
    const statsOffset = terrain_analyze() >>> 0;
    const buffer = memory.buffer;
    const [ocean, landN, lakeN, nLand] = new Uint32Array(buffer, statsOffset, 4);
    return {
      water: new Uint8Array(buffer, terrain_buffer(BufferSlot.Water) >>> 0, cells).slice(),
      lake: new Uint8Array(buffer, terrain_buffer(BufferSlot.Lake) >>> 0, cells).slice(),
      ocean,
      comp: new Int32Array(buffer, terrain_buffer(BufferSlot.WaterComponents) >>> 0, cells).slice(),
      landN,
      lakeN,
      landComp: new Int32Array(buffer, terrain_buffer(BufferSlot.LandComponents) >>> 0, cells).slice(),
      nLand,
      landFrac: landN / cells
    };
  }

  // terrain-analysis/src/worker.ts
  interface AnalysisWorkerMsg {
    seq?: number;
    module: WebAssembly.Module;
    input: AnalysisWorkerInput;
  }
  interface WorkerScope {
    onmessage: ((ev: MessageEvent<AnalysisWorkerMsg>) => void) | null;
    postMessage(msg: unknown, transfer?: Transferable[]): void;
  }
  function isWorkerScope(s: unknown): s is WorkerScope {
    return typeof s === "object" && s !== null && "postMessage" in s;
  }
  if (!isWorkerScope(self)) throw new Error("Worker scope unavailable");
  const channel: WorkerScope = self;
  let cachedModule: WebAssembly.Module | null = null;
  let cachedInstance: WebAssembly.Instance | null = null;
  channel.onmessage = ({ data }: MessageEvent<AnalysisWorkerMsg>) => {
    const seq = data.seq;
    try {
      if (!cachedInstance || cachedModule !== data.module) {
        cachedInstance = new WebAssembly.Instance(data.module);
        cachedModule = data.module;
      }
      const analysis = analyzeTerrain(cachedInstance, data.input);
      channel.postMessage({ ok: true, seq, analysis }, [
        analysis.water.buffer,
        analysis.lake.buffer,
        analysis.comp.buffer,
        analysis.landComp.buffer
      ]);
    } catch (error: unknown) {
      if (!(error instanceof AnalysisFatalError)) {
        cachedInstance = null;
        cachedModule = null;
      }
      channel.postMessage({ ok: false, seq, fatal: error instanceof AnalysisFatalError, error: error instanceof Error ? error.message : String(error) });
    }
  };
})();
