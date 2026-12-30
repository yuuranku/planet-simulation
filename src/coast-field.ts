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
    readonly memory: Pick<WebAssembly.Memory, 'buffer'>;
    readonly coast_prepare: (width: number, height: number, flags: number) => number;
    readonly coast_buffer: (slot: number) => number;
    readonly coast_run: () => void;
}

interface CoastFieldScope {
    Math?: Math;
    AtlasCoastField?: {
        bind(instance: WebAssembly.Instance): void;
        bindFallback(): void;
        compute(draft: CoastFieldInput): CoastFieldBuffers;
    };
    __atlasWasmTraps?: WeakMap<object, Set<() => void>>;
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
            total = Math.ceil(total / 4) * 4; // 槽位按 4 字节对齐，避免 32 位位运算溢出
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
        memory,
        coast_prepare: prepare,
        coast_buffer: slot => offsets[slot] ?? 0,
        coast_run: run,
    };
}

(() => {
    const scope: CoastFieldScope = globalThis;
    const trapMap: WeakMap<object, Set<() => void>> = (scope.__atlasWasmTraps ||= new WeakMap());
    const registerTrap = (ex: object | null | undefined, fb: () => void) => {
        if (!ex || typeof ex !== "object") return;
        let set = trapMap.get(ex);
        if (!set) trapMap.set(ex, set = new Set());
        set.add(fb);
    };
    const poisonExports = (ex: object | null | undefined, fb: () => void) => {
        const set = ex && trapMap.get(ex);
        if (set) {
            trapMap.delete(ex);
            for (const fn of set) try { fn(); } catch (_) { }
        }
        fb();
    };
    let wasm: CoastFieldExports | undefined;
    let usingJs = false;
    function fallbackCoast() {
        wasm = makeJsCoastExports();
        usingJs = true;
    }
    function computeCoast(draft: CoastFieldInput): CoastFieldBuffers {
        if (!wasm) fallbackCoast();
        const active = wasm!;
        const { W, H, terrain, coastStrength, preciseOutline } = draft;
        const cells = W * H;
        if (!Number.isSafeInteger(W) || !Number.isSafeInteger(H) || W <= 0 || H <= 0 || !Number.isSafeInteger(cells)
            || terrain.length !== cells || (coastStrength && coastStrength.length !== cells)
            || (preciseOutline && preciseOutline.length !== cells))
            throw new Error("海岸计算网格尺寸无效");
        const flags = Number(Boolean(coastStrength)) | (Number(Boolean(preciseOutline)) << 1);
        let prepFailed = false;
        try {
            if (!active.coast_prepare(W, H, flags)) {
                prepFailed = true;
                throw new Error("海岸计算网格尺寸返回无效");
            }
            const { buffer } = active.memory;
            new Float32Array(buffer, active.coast_buffer(0) >>> 0, cells).set(terrain);
            if (coastStrength) new Uint8Array(buffer, active.coast_buffer(1) >>> 0, cells).set(coastStrength);
            if (preciseOutline) new Uint8Array(buffer, active.coast_buffer(2) >>> 0, cells).set(preciseOutline);
            active.coast_run();
            const live = active.memory.buffer;
            return {
                sdf: new Float32Array(live, active.coast_buffer(3) >>> 0, cells).slice(),
                hard: new Uint8Array(live, active.coast_buffer(4) >>> 0, cells).slice(),
            };
        } catch (e) {
            // panic="abort" 下 WASM trap 毒化同实例，联动熔断共享实例的全部内核后改走 JS 兜底重试一次。
            if (prepFailed || usingJs) throw e;
            poisonExports(active, () => { if (wasm === active) fallbackCoast(); });
            return computeCoast(draft);
        }
    }
    scope.AtlasCoastField = {
        bind(instance) {
            const raw = instance && instance.exports;
            // 导出不齐只降级本内核（JS 兜底），不抛错连坐同一实例上的其余内核。
            if (!raw || !raw['memory'] || ["coast_prepare", "coast_buffer", "coast_run"].some(n => typeof raw[n] !== "function")) {
                fallbackCoast();
                return;
            }
            const exports = raw as unknown as CoastFieldExports;
            wasm = exports;
            usingJs = false;
            registerTrap(exports, () => { if (wasm === exports) fallbackCoast(); });
        },
        bindFallback: fallbackCoast,
        compute: computeCoast,
    };
})();
