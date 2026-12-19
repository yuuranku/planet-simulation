/* 世界输入包包含推演设置、原始图纸和人物记录。 */
import { zip, Unzip, UnzipInflate, strToU8, strFromU8, type Zippable, type Unzipped } from "fflate";

const LIMIT = 160 * 1024 * 1024;
const FORMAT = 5;
const SCHEMA = "planet-forge-world";
const LEGACY_ENGINES = new Set(["1.4.3", "1.4.6", "1.6.5", "1.6.5.1", "1.6.5.2", "1.6.5.3", "1.6.5.4", "1.6.5.5", "1.6.5.6"]);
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
    codeMount?: string;
    codeAssets?: Record<string, Asset>;
    modSnapshot?: unknown[];
    earthReference?: boolean;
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
    names?: Record<string, unknown>;
    customLabels?: { text: string; pts: number[][] }[];
    evidence?: unknown;
}

interface Manifest extends WorldRecord {
    schema: string;
    format: number;
    resources: Resource[];
    earthBase?: Asset;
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
    decodeEarth?(manifest: unknown, files: Unzipped): Promise<unknown>;
}

type Decoded = { earthReference: unknown } | (Manifest & {
    upgradedFrom: string | null;
    earthArchive?: Blob | undefined;
    earthData?: unknown;
});

function imageResources(state: WorldState, earthBase?: Asset) {
    const refs: Asset[] = earthBase ? [earthBase] : [];
    const input = state.terrainInput;
    if (input) {
        refs.push(input.asset);
        if (input.source) refs.push(input.source.asset);
    }
    if (state.creation?.pack) refs.push(state.creation.pack);
    if (state.humanEdit?.pack) refs.push(state.humanEdit.pack);
    if (state.codeAssets !== undefined) {
        const slots = state.codeAssets;
        if (typeof state.codeMount !== 'string' || !/^[a-f0-9]{64}$/.test(state.codeMount)
            || !slots || typeof slots !== 'object' || Array.isArray(slots)) throw new Error("模组资源缺少代码组合或清单无效");
        for (const [key, asset] of Object.entries(slots)) {
            if (!/^[a-z][a-z0-9.-]{0,63}\/[A-Za-z0-9._-]{1,96}$/.test(key) || asset?.mime !== "application/octet-stream"
                || typeof asset.hash !== "string") throw new Error("模组资源引用无效");
            refs.push({hash:asset.hash, mime:asset.mime, byteLength:asset.byteLength});
        }
    }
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

function hasZipEocd(bytes: Uint8Array): boolean {
    if (bytes.byteLength < 22) return false;
    const minPos = Math.max(0, bytes.byteLength - 65557);
    for (let i = bytes.byteLength - 22; i >= minPos; i--) {
        if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
            const commentLen = bytes[i + 20] | (bytes[i + 21] << 8);
            if (i + 22 + commentLen === bytes.byteLength) return true;
        }
    }
    return false;
}

class AbortUnzipError extends Error {}

function unpack(bytes: Uint8Array) {
    return new Promise<Unzipped>((resolve, reject) => {
        if (!hasZipEocd(bytes)) {
            reject(new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏"));
            return;
        }
        let total = 0;
        let failed = false;
        let pendingFiles = 0;
        const seen = new Set<string>();
        const files: Unzipped = {};
        const fail = (message: string, abortNow = false) => {
            if (!failed) {
                failed = true;
                reject(new Error(message));
            }
            if (abortNow) throw new AbortUnzipError(message);
        };
        const u = new Unzip(file => {
            if (failed) {
                file.terminate?.();
                throw new AbortUnzipError("aborted");
            }
            const name = file.name;
            if (seen.has(name) || !/^(world\.json|assets\/[a-f0-9]{64}\.(png|jpg|webp|bmp|bin))$/.test(name)) {
                file.terminate?.();
                fail("世界文件大小或资源路径无效", true);
                return;
            }
            seen.add(name);
            pendingFiles++;
            const chunks: Uint8Array[] = [];
            let entrySize = 0;
            file.ondata = (error, chunk, final) => {
                if (failed) {
                    file.terminate?.();
                    throw new AbortUnzipError("aborted");
                }
                if (error) {
                    file.terminate?.();
                    fail("无法读取世界存档 ZIP，文件可能不完整或已损坏", true);
                    return;
                }
                total += chunk.byteLength;
                entrySize += chunk.byteLength;
                if (total > LIMIT || entrySize > LIMIT) {
                    file.terminate?.();
                    fail("世界文件大小或资源路径无效", true);
                    return;
                }
                if (chunk.byteLength) chunks.push(chunk);
                if (final) {
                    pendingFiles--;
                    const out = new Uint8Array(entrySize);
                    let off = 0;
                    for (const part of chunks) { out.set(part, off); off += part.byteLength; }
                    files[name] = out;
                }
            };
            file.start();
        });
        u.register(UnzipInflate);
        try {
            u.push(bytes, true);
        } catch (err: unknown) {
            if (!(err instanceof AbortUnzipError)) {
                fail("无法读取世界存档 ZIP，文件可能不完整或已损坏");
            }
            return;
        }
        if (pendingFiles !== 0) {
            fail("无法读取世界存档 ZIP，文件可能不完整或已损坏");
            return;
        }
        if (!failed) resolve(files);
    });
}

export async function encode(record: WorldRecord, assets: Pick<Assets, "get" | "digest">, earthArchive?: Blob) {
    const manifest: Manifest = {
        ...record, schema: SCHEMA, format: FORMAT, markers: record.markers || [],
        customLabels: Array.isArray(record.customLabels) ? record.customLabels : [], names: record.names || {}, resources: [],
    };
    if (earthArchive) {
        manifest.earthBase = { hash: await assets.digest(earthArchive), name: "earth.planet.zip",
            mime: "application/octet-stream", byteLength: earthArchive.size };
    }
    const entries: Zippable = {};
    let resourceBytes = 0;
    for (const meta of imageResources(record.state, manifest.earthBase).values()) {
        const blob = earthArchive && meta.hash === manifest.earthBase?.hash
            ? earthArchive.slice(0, earthArchive.size, meta.mime) : await assets.get(meta.hash);
        const normMime = (v: string) => v.split(";")[0].trim().toLowerCase();
        if (blob.size !== meta.byteLength || (blob.type && normMime(blob.type) !== normMime(meta.mime))) {
            throw new Error("图纸资源大小或格式与设置不一致");
        }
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
    return new Blob([bytes as BlobPart], { type: "application/zip" });
}

export async function decode(file: Blob, options: DecodeOptions | Pick<DecodeOptions, "decodeEarth">): Promise<Decoded> {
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
    if (world?.schema === "planet-forge-earth" && options.decodeEarth) {
        return { earthReference: await options.decodeEarth(world, files) };
    }
    if (!("assets" in options)) throw new Error("个人地球存档的实测底图无效");
    const { engineVersion, rulesVersion, validateState, validatePeople, assets, decodeEarth } = options;
    if (!world || world.schema !== SCHEMA || world.format !== FORMAT) throw new Error("此世界存档格式需要用对应版本打开");
    const upgradedFrom = world.engineVersion === engineVersion ? null : world.engineVersion;
    if (world.rulesVersion !== rulesVersion || (world.engineVersion !== engineVersion && !LEGACY_ENGINES.has(world.engineVersion))) {
        throw new Error("此文件使用其他规则版本，请用对应版本打开");
    }

    // 旧档沿用保存的地图输入与设置，导入后的世界使用当前推演规则。
    const state = world.state;
    if (!state || typeof state !== "object" || Array.isArray(state)) throw new Error("世界设置无效");
    if (upgradedFrom) delete state.engine;
    validateState(state);
    if (!Array.isArray(world.people) || !Array.isArray(world.resources)) throw new Error("人物或资源清单无效");
    validatePeople(world.people, state, upgradedFrom);
    if (!Array.isArray(world.markers) || world.markers.length > 10000
        || world.markers.some(m => !m || !Number.isFinite(m.x) || !Number.isFinite(m.y) || typeof m.n !== "string" || m.n.length > 1000)) {
        throw new Error("地图标记无效");
    }
    if (world.customLabels !== undefined && (!Array.isArray(world.customLabels) || world.customLabels.length > 500
        || world.customLabels.some(label => !label || typeof label.text !== "string" || label.text.length > 200
            || !Array.isArray(label.pts) || label.pts.length > 64 || label.pts.some(point => !Array.isArray(point)
                || point.length < 2 || typeof point[0] !== "number" || typeof point[1] !== "number"
                || !Number.isFinite(point[0]) || !Number.isFinite(point[1]))))) {
        throw new Error("地图嵌字无效");
    }
    function isValidNameEntry([key, val]: [string, unknown]): boolean {
        if (key === "__proto__" || key === "constructor" || key === "prototype") return false;
        if (/^citylocal:\d+$/.test(key)) {
            if (typeof val === "string") return val.length <= 1000;
            if (!val || typeof val !== "object" || Array.isArray(val)) return false;
            const obj = val as Record<string, unknown>;
            for (const [nk, nv] of Object.entries(obj)) {
                if (nk === "__proto__" || nk === "constructor" || nk === "prototype" || typeof nv !== "string" || nv.length > 1000) return false;
            }
            try { return JSON.stringify(obj).length <= 200000; } catch { return false; }
        }
        if (/^(world|[a-zA-Z]+:[a-zA-Z0-9_-]+|deep:(?:cave|seabed|sea):\d+)$/.test(key)) {
            return typeof val === "string" && val.length <= 1000;
        }
        if (/^town(?::[a-zA-Z0-9_.-]+)+$/.test(key)) {
            if (typeof val === "string") return val.length <= 1000;
            if (!val || typeof val !== "object" || Array.isArray(val)) return false;
            const obj = val as Record<string, unknown>;
            if (Object.keys(obj).some(k => k === "__proto__" || k === "constructor" || k === "prototype")) return false;
            if (obj['names'] !== undefined) {
                if (!obj['names'] || typeof obj['names'] !== "object" || Array.isArray(obj['names'])) return false;
                for (const [nk, nv] of Object.entries(obj['names'] as Record<string, unknown>)) {
                    if (nk === "__proto__" || nk === "constructor" || nk === "prototype" || typeof nv !== "string" || nv.length > 1000) return false;
                }
            }
            try { return JSON.stringify(obj).length <= 200000; } catch { return false; }
        }
        return false;
    }
    if (!world.names || typeof world.names !== "object" || Array.isArray(world.names)
        || Object.entries(world.names).some(entry => !isValidNameEntry(entry))) {
        throw new Error("地图命名无效");
    }
    function isValidEvidenceDoc(doc: unknown, allowTowns: boolean): boolean {
        if (!doc || typeof doc !== "object" || Array.isArray(doc)) return false;
        const d = doc as Record<string, unknown>;
        if (Object.keys(d).some(k => k === "__proto__" || k === "constructor" || k === "prototype")) return false;
        for (const listKey of ["items", "pins", "threads", "marks"]) {
            if (d[listKey] !== undefined && (!Array.isArray(d[listKey]) || (d[listKey] as unknown[]).length > 20000)) return false;
        }
        if (d['towns'] !== undefined) {
            if (!allowTowns || !d['towns'] || typeof d['towns'] !== "object" || Array.isArray(d['towns'])) return false;
            const towns = d['towns'] as Record<string, unknown>;
            const tKeys = Object.keys(towns);
            if (tKeys.length > 5000) return false;
            for (const tk of tKeys) {
                if (tk === "__proto__" || tk === "constructor" || tk === "prototype" || !isValidEvidenceDoc(towns[tk], false)) return false;
            }
        }
        return true;
    }
    if (world.evidence !== undefined && world.evidence !== null && !isValidEvidenceDoc(world.evidence, true)) {
        throw new Error("地图标签数据无效");
    }

    if (Boolean(world.earthBase) !== (state.earthReference === true)) throw new Error("个人地球存档缺少实测底图或设置不匹配");
    const expected = imageResources(state, world.earthBase);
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
    let earthArchive: Blob | undefined;
    let earthData: unknown;
    if (world.earthBase) {
        earthArchive = validated.find(([, hash]) => hash === world.earthBase!.hash)![0];
        const decoded = await decode(earthArchive, decodeEarth ? { decodeEarth } : {});
        if (!("earthReference" in decoded) || !decoded.earthReference) throw new Error("个人地球存档的实测底图无效");
        earthData = decoded.earthReference;
    }
    for (const [blob, hash] of validated) {
        if (hash !== world.earthBase?.hash) await assets.put(blob, hash);
    }
    return { ...world, engineVersion, state, upgradedFrom, earthArchive, earthData };
}
