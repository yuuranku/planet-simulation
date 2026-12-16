// 创作台子 Worker 通过 importScripts 加载的全局对象（G.Creation / G.AtlasCoastField）的类型边界。
// 运行时形状由 src/sim/parts/creation/99-tail.part.js 注册的 CSim 与 src/coast-field.ts 决定。
// 不扩展全局 Window：主线程已有 Window.Creation 声明，Worker 文件通过本接口的局部断言收窄。
interface CreationWorkerApi {
    pack(doc: unknown): Uint8Array<ArrayBuffer>;
    coarseLakeMask(lakes: unknown, width: number, height: number): ArrayLike<number> | null | undefined;
    flipMask(doc: unknown, base: unknown): Uint8Array | null;
    coastSource(doc: unknown, base: unknown): unknown;
    coastField(source: unknown): { sdf: ArrayBufferView; hard: ArrayBufferView };
}

interface AtlasCoastFieldApi {
    bind(instance: WebAssembly.Instance): void;
    bindFallback(): void;
}
