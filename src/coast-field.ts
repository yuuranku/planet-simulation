interface CoastFieldInput {
    readonly W: number;
    readonly H: number;
    readonly terrain: Float32Array;
    readonly coastStrength?: Uint8Array | null;
    readonly preciseOutline?: Uint8Array | null;
}

interface CoastFieldBuffers {
    readonly sdf: Float32Array;
    readonly hard: Uint8Array;
}

interface CoastFieldExports {
    readonly memory: WebAssembly.Memory;
    readonly coast_prepare: (width: number, height: number, flags: number) => number;
    readonly coast_buffer: (slot: number) => number;
    readonly coast_run: () => void;
}

interface CoastFieldScope {
    AtlasCoastField: {
        bind(instance: WebAssembly.Instance): void;
        bindFallback(): void;
        compute(draft: CoastFieldInput): CoastFieldBuffers;
    };
}

// JS 兜底内核：coast.rs 的直译，供 WASM 加载失败时降级，与 Rust 版逐数值对齐。
function makeJsCoastExports(): CoastFieldExports {
    const memory: { buffer: ArrayBuffer } = { buffer: new ArrayBuffer(0) };
    let width = 0;
    let height = 0;
    let cells = 0;
    let offsets: number[] = [];
    let terrain = new Float32Array(0);
    let strength = new Uint8Array(0);
    let precise = new Uint8Array(0);
    let distance = new Float32Array(0);
    let hard = new Uint8Array(0);
    const CAP = 12.0;
    const EPSILON = 1e-5;
    function prepare(w: number, h: number, flags: number): number {
        if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w <= 0 || h <= 0) return 0;
        width = w;
        height = h;
        cells = w * h;
        const sizes = [cells * 4, flags & 1 ? cells : 0, flags & 2 ? cells : 0, cells * 4, cells];
        let total = 0;
        offsets = [];
        for (const size of sizes) {
            total = (total + 3) & ~3; // 槽位按 4 字节对齐，与真身分配器的自然对齐一致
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
    function relax(i: number, j: number, step: number): void {
        const candidate = distance[j] + step;
        const current = distance[i];
        if (candidate < current - EPSILON) {
            distance[i] = candidate;
            hard[i] = hard[j];
        } else if (Math.abs(candidate - current) < EPSILON && hard[j] !== 0) {
            hard[i] = 1;
        }
    }
    const partialEdge = (v: number): boolean => (v & 3) === 1 || (v & 3) === 2;
    function run(): void {
        distance.fill(CAP);
        hard.fill(0);
        for (let y = 0; y < height; y++) {
            const row = y * width;
            for (let x = 0; x < width; x++) {
                const i = row + x;
                const west = x === 0 ? width - 1 : x - 1;
                const east = x + 1 === width ? 0 : x + 1;
                const neighbors: number[] = [row + east, row + west];
                if (y > 0) neighbors.push(row - width + x);
                if (y + 1 < height) neighbors.push(row + width + x);
                const land = terrain[i] > 0;
                for (const j of neighbors) {
                    if ((terrain[j] > 0) === land) continue;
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
                    relax(i, row + west, 1.0);
                    if (y > 0) {
                        const above = row - width;
                        relax(i, above + x, 1.0);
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
                    relax(i, row + east, 1.0);
                    if (y + 1 < height) {
                        const below = row + width;
                        relax(i, below + x, 1.0);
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
        memory: memory as unknown as WebAssembly.Memory,
        coast_prepare: prepare,
        coast_buffer: slot => offsets[slot] ?? 0,
        coast_run: run,
    };
}

(() => {
    let wasm: CoastFieldExports | undefined;
    let usingJs = false;
    const api: CoastFieldScope["AtlasCoastField"] = {
        bind(instance) {
            const exports = instance.exports as unknown as CoastFieldExports;
            // 导出不齐只降级本内核（JS 兜底），不抛错连坐同一实例上的其余内核。
            if (!exports.memory || ["coast_prepare", "coast_buffer", "coast_run"].some(n => typeof (exports as any)[n] !== "function")) {
                wasm = makeJsCoastExports();
                usingJs = true;
                return;
            }
            wasm = exports;
            usingJs = false;
        },
        bindFallback() {
            wasm = makeJsCoastExports();
            usingJs = true;
        },
        compute(draft) {
            if (!wasm) throw new Error("海岸计算内核尚未就绪");
            const { W, H, terrain, coastStrength, preciseOutline } = draft;
            const cells = W * H;
            if (terrain.length !== cells || (coastStrength && coastStrength.length !== cells)
                || (preciseOutline && preciseOutline.length !== cells))
                throw new Error("海岸计算网格尺寸无效");
            const flags = Number(Boolean(coastStrength)) | (Number(Boolean(preciseOutline)) << 1);
            try {
                if (!wasm.coast_prepare(W, H, flags)) throw new Error("海岸计算网格尺寸返回无效");
                const { buffer } = wasm.memory;
                new Float32Array(buffer, wasm.coast_buffer(0), cells).set(terrain);
                if (coastStrength) new Uint8Array(buffer, wasm.coast_buffer(1), cells).set(coastStrength);
                if (preciseOutline) new Uint8Array(buffer, wasm.coast_buffer(2), cells).set(preciseOutline);
                wasm.coast_run();
                const live = wasm.memory.buffer;
                return {
                    sdf: new Float32Array(live, wasm.coast_buffer(3), cells).slice(),
                    hard: new Uint8Array(live, wasm.coast_buffer(4), cells).slice(),
                };
            } catch (e) {
                // WASM trap/异常：解绑本内核改走 JS 兜底并重试一次，不影响其余内核。
                if (usingJs) throw e;
                wasm = makeJsCoastExports();
                usingJs = true;
                return api.compute(draft); // 不用 this：compute 被解构调用时 this 会丢，闭包引用 api 才稳
            }
        },
    };
    (globalThis as unknown as CoastFieldScope).AtlasCoastField = api;
})();
