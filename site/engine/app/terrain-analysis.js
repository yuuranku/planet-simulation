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
  function analyzeTerrain(instance, { W, H, terrain, fineLakes }) {
    const cells = W * H;
    if (!Number.isSafeInteger(W) || !Number.isSafeInteger(H) || W <= 0 || H <= 0 || !Number.isSafeInteger(cells) || terrain.length !== cells) {
      throw new Error("\u5730\u5F62\u7F51\u683C\u5C3A\u5BF8\u65E0\u6548");
    }
    if (fineLakes && fineLakes.length !== cells * 4) throw new Error("\u6E56\u6CCA\u7F51\u683C\u5C3A\u5BF8\u4E0E\u5730\u5F62\u4E0D\u4E00\u81F4");
    const { memory, terrain_prepare, terrain_buffer, terrain_analyze } = instance.exports;
    if (!terrain_prepare(W, H, Number(fineLakes !== null))) throw new Error("\u65E0\u6CD5\u5206\u914D\u5730\u5F62\u5206\u6790\u7F51\u683C");
    new Float32Array(memory.buffer, terrain_buffer(BufferSlot.Terrain), cells).set(terrain);
    if (fineLakes) {
      new Uint8Array(memory.buffer, terrain_buffer(BufferSlot.FineLakes), fineLakes.length).set(fineLakes);
    }
    const statsOffset = terrain_analyze();
    const buffer = memory.buffer;
    const [ocean, landN, lakeN, nLand] = new Uint32Array(buffer, statsOffset, 4);
    return {
      water: new Uint8Array(buffer, terrain_buffer(BufferSlot.Water), cells).slice(),
      lake: new Uint8Array(buffer, terrain_buffer(BufferSlot.Lake), cells).slice(),
      ocean,
      comp: new Int32Array(buffer, terrain_buffer(BufferSlot.WaterComponents), cells).slice(),
      landN,
      lakeN,
      landComp: new Int32Array(buffer, terrain_buffer(BufferSlot.LandComponents), cells).slice(),
      nLand,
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
  var runtime;
  function ready() {
    loading ??= (async () => {
      const response = await fetch(wasmUrl);
      if (!response.ok) throw new Error(`\u5730\u5F62\u5206\u6790\u6A21\u5757\u52A0\u8F7D\u5931\u8D25\uFF08${response.status}\uFF09`);
      const loaded = await WebAssembly.instantiateStreaming(response);
      Hydro.bindPriorityFlood(loaded.instance);
      AtlasCoastField.bind(loaded.instance);
      runtime = loaded;
    })().catch((error) => {
      loading = void 0;
      throw error;
    });
    return loading;
  }
  function getRuntime() {
    if (!runtime) throw new Error("\u5730\u5F62\u5206\u6790\u6A21\u5757\u5C1A\u672A\u5C31\u7EEA");
    return runtime;
  }
  function analyze(input) {
    return analyzeTerrain(getRuntime().instance, input);
  }
  function start(input, onSuccess, onError) {
    const request = { module: getRuntime().module, input };
    const worker = new Worker(workerUrl);
    worker.onmessage = ({ data }) => {
      if (data.ok === true) onSuccess(data.analysis);
      else onError(new Error(data.error));
    };
    worker.onerror = (event) => onError(new Error(event.message || "\u5730\u5F62\u5206\u6790\u8FDB\u7A0B\u65E0\u6CD5\u8FD0\u884C"));
    worker.onmessageerror = () => onError(new Error("\u5730\u5F62\u5206\u6790\u7ED3\u679C\u65E0\u6548"));
    try {
      worker.postMessage(request);
    } catch (error) {
      worker.terminate();
      throw error;
    }
    return worker;
  }
  var terrainAnalysis = { ready, analyze, start };
  Object.assign(globalThis, { TerrainAnalysis: terrainAnalysis });
})();
