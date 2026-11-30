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
        compute(draft: CoastFieldInput): CoastFieldBuffers;
    };
}

(() => {
    let wasm: CoastFieldExports | undefined;
    (globalThis as unknown as CoastFieldScope).AtlasCoastField = {
        bind(instance) {
            const exports = instance.exports as unknown as CoastFieldExports;
            if (typeof exports.coast_prepare !== "function")
                throw new Error("海岸计算模块版本不匹配");
            wasm = exports;
        },
        compute(draft) {
            if (!wasm) throw new Error("海岸计算内核尚未就绪");
            const { W, H, terrain, coastStrength, preciseOutline } = draft;
            const cells = W * H;
            if (terrain.length !== cells || (coastStrength && coastStrength.length !== cells)
                || (preciseOutline && preciseOutline.length !== cells))
                throw new Error("海岸计算网格尺寸无效");
            const flags = Number(Boolean(coastStrength)) | (Number(Boolean(preciseOutline)) << 1);
            if (!wasm.coast_prepare(W, H, flags)) throw new Error("海岸计算网格尺寸无效");

            const { buffer } = wasm.memory;
            new Float32Array(buffer, wasm.coast_buffer(0), cells).set(terrain);
            if (coastStrength) new Uint8Array(buffer, wasm.coast_buffer(1), cells).set(coastStrength);
            if (preciseOutline) new Uint8Array(buffer, wasm.coast_buffer(2), cells).set(preciseOutline);
            wasm.coast_run();

            // The same WebAssembly workspace is reused for later requests.
            return {
                sdf: new Float32Array(buffer, wasm.coast_buffer(3), cells).slice(),
                hard: new Uint8Array(buffer, wasm.coast_buffer(4), cells).slice(),
            };
        },
    };
})();
