"use strict";
function makeJsCoastExports() {
  const memory = { buffer: new ArrayBuffer(0) };
  let width = 0;
  let height = 0;
  let cells = 0;
  let offsets = [];
  let terrain = new Float32Array(0);
  let strength = new Uint8Array(0);
  let precise = new Uint8Array(0);
  let distance = new Float32Array(0);
  let hard = new Uint8Array(0);
  const CAP = 12;
  const EPSILON = 1e-5;
  function prepare(w, h, flags) {
    if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w <= 0 || h <= 0) return 0;
    width = w;
    height = h;
    cells = w * h;
    const sizes = [cells * 4, flags & 1 ? cells : 0, flags & 2 ? cells : 0, cells * 4, cells];
    let total = 0;
    offsets = [];
    for (const size of sizes) {
      total = total + 3 & ~3;
      offsets.push(total);
      total += size;
    }
    memory.buffer = new ArrayBuffer(total);
    const b = memory.buffer;
    terrain = new Float32Array(b, offsets[0], cells);
    strength = new Uint8Array(b, offsets[1], flags & 1 ? cells : 0);
    precise = new Uint8Array(b, offsets[2], flags & 2 ? cells : 0);
    distance = new Float32Array(b, offsets[3], cells);
    hard = new Uint8Array(b, offsets[4], cells);
    return 1;
  }
  function relax(i, j, step) {
    const candidate = distance[j] + step;
    const current = distance[i];
    if (candidate < current - EPSILON) {
      distance[i] = candidate;
      hard[i] = hard[j];
    } else if (Math.abs(candidate - current) < EPSILON && hard[j] !== 0) {
      hard[i] = 1;
    }
  }
  const partialEdge = (v) => (v & 3) === 1 || (v & 3) === 2;
  function run() {
    distance.fill(CAP);
    hard.fill(0);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const i = row + x;
        const west = x === 0 ? width - 1 : x - 1;
        const east = x + 1 === width ? 0 : x + 1;
        const neighbors = [row + east, row + west];
        if (y > 0) neighbors.push(row - width + x);
        if (y + 1 < height) neighbors.push(row + width + x);
        const land = terrain[i] > 0;
        for (const j of neighbors) {
          if (terrain[j] > 0 === land) continue;
          distance[i] = 0.5;
          const authoredEdge = strength.length > 0 && (strength[i] === 0 || strength[j] === 0);
          const fineEdge = precise.length > 0 && (partialEdge(precise[i]) || partialEdge(precise[j]));
          if (authoredEdge || fineEdge) hard[i] = 1;
        }
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
          const i = row + x;
          const west = x === 0 ? width - 1 : x - 1;
          const east = x + 1 === width ? 0 : x + 1;
          relax(i, row + west, 1);
          if (y > 0) {
            const above = row - width;
            relax(i, above + x, 1);
            relax(i, above + west, 1.414);
            relax(i, above + east, 1.414);
          }
        }
      }
      for (let y = height - 1; y >= 0; y--) {
        const row = y * width;
        for (let x = width - 1; x >= 0; x--) {
          const i = row + x;
          const west = x === 0 ? width - 1 : x - 1;
          const east = x + 1 === width ? 0 : x + 1;
          relax(i, row + east, 1);
          if (y + 1 < height) {
            const below = row + width;
            relax(i, below + x, 1);
            relax(i, below + west, 1.414);
            relax(i, below + east, 1.414);
          }
        }
      }
    }
    for (let i = 0; i < cells; i++)
      if (!(terrain[i] > 0)) distance[i] = -distance[i];
  }
  return {
    memory,
    coast_prepare: prepare,
    coast_buffer: (slot) => offsets[slot] ?? 0,
    coast_run: run
  };
}
(() => {
  let wasm;
  globalThis.AtlasCoastField = {
    bind(instance) {
      const exports = instance.exports;
      if (typeof exports.coast_prepare !== "function")
        throw new Error("海岸计算模块版本不匹配");
      wasm = exports;
    },
    bindFallback() {
      wasm = makeJsCoastExports();
    },
    compute(draft) {
      if (!wasm) throw new Error("海岸计算内核尚未就绪");
      const { W, H, terrain, coastStrength, preciseOutline } = draft;
      const cells = W * H;
      if (terrain.length !== cells || coastStrength && coastStrength.length !== cells || preciseOutline && preciseOutline.length !== cells)
        throw new Error("海岸计算网格尺寸无效");
      const flags = Number(Boolean(coastStrength)) | Number(Boolean(preciseOutline)) << 1;
      if (!wasm.coast_prepare(W, H, flags)) throw new Error("海岸计算网格尺寸无效");
      const { buffer } = wasm.memory;
      new Float32Array(buffer, wasm.coast_buffer(0), cells).set(terrain);
      if (coastStrength) new Uint8Array(buffer, wasm.coast_buffer(1), cells).set(coastStrength);
      if (preciseOutline) new Uint8Array(buffer, wasm.coast_buffer(2), cells).set(preciseOutline);
      wasm.coast_run();
      return {
        sdf: new Float32Array(buffer, wasm.coast_buffer(3), cells).slice(),
        hard: new Uint8Array(buffer, wasm.coast_buffer(4), cells).slice()
      };
    }
  };
})();
