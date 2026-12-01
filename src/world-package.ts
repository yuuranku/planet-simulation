/* 世界输入包包含推演设置、原始图纸和人物记录。 */
import { zip, unzip, strToU8, strFromU8, type Zippable, type Unzipped } from "fflate";

const LIMIT = 160 * 1024 * 1024;
const FORMAT = 5;
const SCHEMA = "planet-forge-world";
const LEGACY_ENGINES = new Set(["1.4.3", "1.4.6"]);
const extensions = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/bmp": "bmp",
    "application/octet-stream": "bin",
};

interface Asset {
    hash: string;
    mime: keyof typeof extensions;
    byteLength: number;
    name?: string;
}

interface Resource extends Asset {
    path: string;
}

interface WorldState {
    engine?: string;
    terrainInput?: { asset: Asset; source?: { asset: Asset } };
    creation?: { pack: Asset };
    humanEdit?: { pack: Asset };
}

interface WorldRecord {
    engineVersion: string;
    rulesVersion: string;
    state: WorldState;
    people: unknown[];
    markers?: { x: number; y: number; n: string }[];
    names?: Record<string, string>;
}

interface Manifest extends WorldRecord {
    schema: string;
    format: number;
    resources: Resource[];
}

interface Assets {
    get(hash: string): Promise<Blob>;
    digest(blob: Blob): Promise<string>;
    put(blob: Blob, hash: string): Promise<unknown>;
}

interface DecodeOptions {
    engineVersion: string;
    rulesVersion: string;
    validateState(state: WorldState): unknown;
    validatePeople(people: unknown[], state: WorldState, upgradedFrom: string | null): void;
    assets: Assets;
}

function imageResources(state: WorldState) {
    const refs: Asset[] = [];
    const input = state.terrainInput;
    if (input) {
        refs.push(input.asset);
        if (input.source) refs.push(input.source.asset);
    }
    if (state.creation?.pack) refs.push(state.creation.pack);
    if (state.humanEdit?.pack) refs.push(state.humanEdit.pack);
    const byHash = new Map<string, Resource>();
    for (const meta of refs) {
        if (!meta || !/^[a-f0-9]{64}$/.test(meta.hash) || !Object.hasOwn(extensions, meta.mime)
            || !Number.isInteger(meta.byteLength) || meta.byteLength < 1 || meta.byteLength > 128 * 1024 * 1024) {
            throw new Error("世界资源清单无效");
        }
        const previous = byHash.get(meta.hash);
        if (previous && (previous.mime !== meta.mime || previous.byteLength !== meta.byteLength)) {
            throw new Error("同一世界资源的引用不一致");
        }
        if (!previous) byHash.set(meta.hash, { ...meta, path: `assets/${meta.hash}.${extensions[meta.mime]}` });
    }
    return byHash;
}

function pack(files: Zippable) {
    return new Promise<Uint8Array>((resolve, reject) => {
        zip(files, { level: 1 }, (error, bytes) => error ? reject(error) : resolve(bytes));
    });
}

function unpack(bytes: Uint8Array) {
    return new Promise<Unzipped>((resolve, reject) => {
        let total = 0;
        let rejected = false;
        const seen = new Set<string>();
        unzip(bytes, { filter: entry => {
            total += entry.originalSize;
            if (total > LIMIT || seen.has(entry.name)
                || !/^(world\.json|assets\/[a-f0-9]{64}\.(png|jpg|webp|bmp|bin))$/.test(entry.name)) {
                rejected = true;
            }
            seen.add(entry.name);
            return !rejected;
        } }, (error, files) => {
            if (rejected) reject(new Error("世界文件大小或资源路径无效"));
            else if (error) reject(new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏"));
            else resolve(files);
        });
    });
}

export async function encode(record: WorldRecord, assets: Pick<Assets, "get" | "digest">) {
    const manifest: Manifest = {
        ...record, schema: SCHEMA, format: FORMAT, markers: record.markers || [], names: record.names || {}, resources: [],
    };
    const entries: Zippable = {};
    let resourceBytes = 0;
    for (const meta of imageResources(record.state).values()) {
        const blob = await assets.get(meta.hash);
        if (blob.size !== meta.byteLength || blob.type !== meta.mime) throw new Error("图纸资源大小或格式与设置不一致");
        if (await assets.digest(blob) !== meta.hash) throw new Error("图纸资源校验失败");
        entries[meta.path] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
        resourceBytes += blob.size;
        manifest.resources.push(meta);
    }
    const manifestBytes = strToU8(JSON.stringify(manifest));
    if (manifestBytes.byteLength + resourceBytes > LIMIT - 4096) throw new Error("世界输入包超过 160 MB，请减少保存的人物或图纸大小");
    entries["world.json"] = manifestBytes;
    const bytes = await pack(entries);
    if (bytes.byteLength > LIMIT) throw new Error("世界输入包超过 160 MB");
    return new Blob([bytes], { type: "application/zip" });
}

export async function decode(file: Blob, { engineVersion, rulesVersion, validateState, validatePeople, assets }: DecodeOptions) {
    if (!file.size || file.size > LIMIT) throw new Error("世界文件过大或为空");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const header = new TextDecoder().decode(bytes.subarray(0, 256));
    if (/^\s*\{\s*"schema"\s*:\s*"planet-forge-world-v1"/.test(header)) {
        throw new Error("检测到早期 .planet.json 存档，请用保存该文件的版本打开");
    }
    const files = await unpack(bytes);
    if (!files["world.json"]) throw new Error("压缩包里缺少世界清单，请选择程序导出的 .planet.zip 存档");

    let world: Manifest;
    try {
        world = JSON.parse(strFromU8(files["world.json"]));
    } catch {
        throw new Error("世界存档清单无法读取");
    }
    if (!world || world.schema !== SCHEMA || world.format !== FORMAT) throw new Error("此世界存档格式需要用对应版本打开");
    const upgradedFrom = world.engineVersion === engineVersion ? null : world.engineVersion;
    if (world.rulesVersion !== rulesVersion || (world.engineVersion !== engineVersion && !LEGACY_ENGINES.has(world.engineVersion))) {
        throw new Error("此文件使用其他规则版本，请用对应版本打开");
    }

    // 旧档沿用保存的地图输入与设置，导入后的世界使用当前推演规则。
    const state = world.state;
    if (upgradedFrom && state) delete state.engine;
    validateState(state);
    if (!Array.isArray(world.people) || !Array.isArray(world.resources)) throw new Error("人物或资源清单无效");
    validatePeople(world.people, state, upgradedFrom);
    if (!Array.isArray(world.markers) || world.markers.length > 10000
        || world.markers.some(m => !m || !Number.isFinite(m.x) || !Number.isFinite(m.y) || typeof m.n !== "string" || m.n.length > 1000)) {
        throw new Error("地图标记无效");
    }
    if (!world.names || typeof world.names !== "object" || Array.isArray(world.names)
        || Object.entries(world.names).some(([key, name]) => !/^(world|[a-zA-Z]+:[a-zA-Z0-9_-]+)$/.test(key) || typeof name !== "string" || name.length > 1000)) {
        throw new Error("地图命名无效");
    }

    const expected = imageResources(state);
    if (world.resources.length !== expected.size) throw new Error("图纸资源数量不一致");
    const validated: [Blob, string][] = [];
    const seen = new Set<string>();
    for (const meta of world.resources) {
        const ref = meta && expected.get(meta.hash);
        if (!ref || seen.has(meta.hash) || meta.mime !== ref.mime || meta.byteLength !== ref.byteLength || meta.path !== ref.path) {
            throw new Error("图纸资源引用不一致");
        }
        seen.add(meta.hash);
        const bytes = files[meta.path];
        if (!bytes || bytes.byteLength !== meta.byteLength) throw new Error("图纸资源丢失或不完整");
        const blob = new Blob([bytes], { type: meta.mime });
        if (await assets.digest(blob) !== meta.hash) throw new Error("图纸资源校验失败");
        validated.push([blob, meta.hash]);
    }
    if (Object.keys(files).length !== 1 + validated.length) throw new Error("世界文件含有未登记的资源");
    // 完整校验后才写入资源库，失败不覆盖当前世界。
    for (const [blob, hash] of validated) await assets.put(blob, hash);
    return { ...world, engineVersion, state, upgradedFrom };
}
