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
  function analyzeTerrain(instance: any, { W, H, terrain, fineLakes }: any) {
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

  // terrain-analysis/src/worker.ts
  var channel = self;
  channel.onmessage = ({ data }: any) => {
    try {
      const analysis = analyzeTerrain(new WebAssembly.Instance(data.module), data.input);
      (channel as any).postMessage({ ok: true, analysis }, [
        analysis.water.buffer,
        analysis.lake.buffer,
        analysis.comp.buffer,
        analysis.landComp.buffer
      ]);
    } catch (error: any) {
      (channel as any).postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  };
})();
