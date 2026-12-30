/* 世界输入包包含推演设置、原始图纸和人物记录。 */
import { zip, zipSync, Inflate, Unzip, UnzipInflate, UnzipPassThrough, strToU8, strFromU8, type Zippable, type Unzipped } from "fflate";

// 由页面加载的 Creation 统一读取原始与 gzip 底稿，校验稀疏列和数组布局。
declare const Creation: { unpackAsset(blob: Blob): Promise<{ W: number; H: number }> };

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
    codeMount?: unknown;
    modSnapshot?: unknown[];
    earthReference?: boolean;
    res?: number | null;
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
    validateEarth?(earth: unknown): Promise<void>;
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

export function zipModFiles(files: Record<string, Uint8Array>): Uint8Array {
    return zipSync(files, { level: 1 });
}

export function zipModFilesAsync(files: Record<string, Uint8Array>): Promise<Uint8Array> {
    return pack(files);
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

// 由 fflate 解析 ZIP 边界。大图层先取原始 DEFLATE 字节，交给浏览器异步流解压，
// 避免一次在界面线程上同步展开整套地球底图。
class DeflateBytes extends UnzipPassThrough {
    static override compression = 8;
}

function parseZipCentralMeta(bytes: Uint8Array): Map<string, { crc: number; uncompSize: number }> | null {
    if (bytes.byteLength < 22) return null;
    const minPos = Math.max(0, bytes.byteLength - 65557);
    let eocdPos = -1;
    for (let i = bytes.byteLength - 22; i >= minPos; i--) {
        if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
            const commentLen = bytes[i + 20] | (bytes[i + 21] << 8);
            if (i + 22 + commentLen === bytes.byteLength) { eocdPos = i; break; }
        }
    }
    if (eocdPos < 0) return null;
    const cdSize = readU32LE(bytes, eocdPos + 12);
    const cdOffset = readU32LE(bytes, eocdPos + 16);
    if (cdSize === 0xffffffff || cdOffset === 0xffffffff || cdOffset + cdSize !== eocdPos) return null;
    const meta = new Map<string, { crc: number; uncompSize: number }>();
    let pos = cdOffset;
    const cdEnd = cdOffset + cdSize;
    while (pos < cdEnd) {
        if (pos + 46 > cdEnd || readU32LE(bytes, pos) !== 0x02014b50) return null;
        const crc = readU32LE(bytes, pos + 16);
        const uncompSize = readU32LE(bytes, pos + 24);
        const nameLen = readU16LE(bytes, pos + 28);
        const extraLen = readU16LE(bytes, pos + 30);
        const commentLen = readU16LE(bytes, pos + 32);
        if (pos + 46 + nameLen + extraLen + commentLen > cdEnd) return null;
        const name = strFromU8(bytes.subarray(pos + 46, pos + 46 + nameLen));
        meta.set(name, { crc, uncompSize });
        pos += 46 + nameLen + extraLen + commentLen;
    }
    return meta;
}

async function expandLayers(
    files: Unzipped,
    layers: string[],
    total: number,
    limit: number,
    meta: Map<string, { crc: number; uncompSize: number }> | null
) {
    for (const name of layers) {
        const expected = meta?.get(name);
        if (typeof DecompressionStream !== "function") {
            throw new Error("无法读取世界存档 ZIP，当前环境不支持流式解压");
        }
        const reader = new Blob([files[name] as BlobPart]).stream()
            .pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        const chunks: Uint8Array<ArrayBuffer>[] = [];
        let length = 0;
        let crcState = 0xffffffff;
        try {
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                total += value.length;
                if (total > limit || (expected && expected.uncompSize !== 0xffffffff && length + value.length > expected.uncompSize)) {
                    await reader.cancel().catch(() => {});
                    throw new Error("世界文件大小或资源路径无效");
                }
                for (let i = 0; i < value.length; i++) {
                    crcState = CRC32_TABLE[(crcState ^ value[i]) & 0xff] ^ (crcState >>> 8);
                }
                chunks.push(value);
                length += value.length;
            }
        } catch (err: unknown) {
            await reader.cancel().catch(() => {});
            if (err instanceof Error && err.message === "世界文件大小或资源路径无效") throw err;
            throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
        }
        const actualCrc = (crcState ^ 0xffffffff) >>> 0;
        if (expected && ((expected.uncompSize !== 0xffffffff && length !== expected.uncompSize) || actualCrc !== expected.crc)) {
            throw new Error("无法读取世界存档 ZIP，分块 CRC 校验失败：" + name);
        }
        files[name] = joinChunks(chunks, length);
    }
    return files;
}

function joinChunks(chunks: Uint8Array<ArrayBuffer>[], size: number) {
    if (chunks.length === 1 && chunks[0].buffer.byteLength === size) return chunks[0];
    const out = new Uint8Array(size);
    let off = 0;
    for (const part of chunks) { out.set(part, off); off += part.byteLength; }
    return out;
}

function unpack(bytes: Uint8Array, allowed: RegExp = /^(world\.json|assets\/[a-f0-9]{64}\.(png|jpg|webp|bmp|bin))$/, limit: number = LIMIT) {
    return new Promise<Unzipped>((resolve, reject) => {
        if (!hasZipEocd(bytes)) {
            reject(new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏"));
            return;
        }
        let total = 0;
        let rawTotal = 0;
        let failed = false;
        let pendingFiles = 0;
        const seen = new Set<string>();
        const files: Unzipped = {};
        const layers: string[] = [];
        const fail = (message: string, abortNow = false) => {
            if (!failed) {
                failed = true;
                reject(new Error(message));
            }
            if (abortNow) throw new AbortUnzipError(message);
        };
        const centralMeta = parseZipCentralMeta(bytes);
        const u = new Unzip(file => {
            if (failed) {
                file.terminate?.();
                throw new AbortUnzipError("aborted");
            }
            const name = file.name;
            if (seen.has(name) || !allowed.test(name)) {
                file.terminate?.();
                fail("世界文件大小或资源路径无效", true);
                return;
            }
            seen.add(name);
            const large = typeof DecompressionStream === "function" && file.compression === 8 && (file.size ?? 0) >= 512 * 1024;
            if (large) layers.push(name);
            u.register(large ? DeflateBytes : UnzipInflate);
            pendingFiles++;
            const chunks: Uint8Array<ArrayBuffer>[] = [];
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
                if (!large) total += chunk.byteLength;
                else rawTotal += chunk.byteLength;
                entrySize += chunk.byteLength;
                if (total > limit || rawTotal > limit || total + rawTotal > limit || entrySize > limit) {
                    file.terminate?.();
                    fail("世界文件大小或资源路径无效", true);
                    return;
                }
                if (chunk.byteLength) chunks.push(chunk);
                if (final) {
                    pendingFiles--;
                    files[name] = joinChunks(chunks, entrySize);
                }
            };
            file.start();
        });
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
        if (!failed) resolve(expandLayers(files, layers, total, limit, centralMeta));
    });
}

export async function encode(record: WorldRecord, assets: Pick<Assets, "get" | "digest">, earthArchive?: Blob) {
    checkLabelCount(record.customLabels);
    checkEarthFlag(record.state);
    const manifest: Manifest = {
        ...record, schema: SCHEMA, format: FORMAT, markers: record.markers || [],
        customLabels: Array.isArray(record.customLabels) ? record.customLabels : [], names: record.names || {}, resources: [],
    };
    Reflect.deleteProperty(manifest, "importId");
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
        const actualMime = blob.type ? normMime(blob.type) : "";
        if (blob.size !== meta.byteLength || (actualMime && actualMime !== "application/octet-stream" && actualMime !== normMime(meta.mime))) {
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

export const MAX_CUSTOM_LABELS = 500;
function checkLabelCount(labels: unknown) {
    if (Array.isArray(labels) && labels.length > MAX_CUSTOM_LABELS)
        throw Error('地图嵌字最多支持 ' + MAX_CUSTOM_LABELS + ' 项，请减少后再试');
}

function validateLayers(world: Pick<WorldRecord, "markers" | "customLabels" | "names" | "evidence">) {
    if (!Array.isArray(world.markers) || world.markers.length > 10000
        || world.markers.some(m => !m || !Number.isFinite(m.x) || !Number.isFinite(m.y) || typeof m.n !== "string" || m.n.length > 1000)) {
        throw new Error("地图标记无效");
    }
    checkLabelCount(world.customLabels);
    if (world.customLabels !== undefined && (!Array.isArray(world.customLabels)
        || world.customLabels.some(label => !label || typeof label.text !== "string" || label.text.length > 200
            || !Array.isArray(label.pts) || label.pts.length > 64 || label.pts.some(point => !Array.isArray(point)
                || point.length < 2 || typeof point[0] !== "number" || typeof point[1] !== "number"
                || !Number.isFinite(point[0]) || !Number.isFinite(point[1]))))) {
        throw new Error("地图嵌字无效");
    }
    function isValidNameEntry([key, val]: [string, unknown]): boolean {
        if (key === "__proto__" || key === "constructor" || key === "prototype") return false;
        if (key.startsWith("mineral:")) return /^mineral:m_[a-z0-9]{6}$/.test(key) && typeof val === "string" && val.length <= 1000;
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
}

function validatePhotoRefs(evidence: unknown, ids: Set<string>) {
    if (!evidence) return;
    const doc = evidence as { items?: unknown[]; towns?: Record<string, { items?: unknown[] }> };
    function requireId(id: unknown) {
        if (typeof id !== "string" || !ids.has(id)) throw Error("地图笔记缺少照片：" + String(id));
    }
    for (const page of [doc, ...Object.values(doc.towns ?? {})]) {
        if (!page || typeof page !== "object") throw Error("笔记页无效");
        for (const item of Array.isArray(page.items) ? page.items : []) {
            if (!item || typeof item !== "object") throw Error("笔记条目无效");
            const entry = item as {photo?: {id?: unknown}; blocks?: unknown};
            if (entry.photo) {
                if (typeof entry.photo !== "object") throw Error("笔记照片字段无效");
                requireId(entry.photo.id);
            }
            if (entry.blocks !== undefined) {
                if (!Array.isArray(entry.blocks)) throw Error("笔记内容块无效");
                for (const block of entry.blocks) {
                    if (!block || typeof block !== "object") throw Error("笔记内容块无效");
                    const b = block as {type?: string; photo?: unknown};
                    if (b.type === "photo") requireId(b.photo);
                }
            }
        }
    }
}

function checkEarthFlag(state: WorldState) {
    if (state.earthReference !== undefined && typeof state.earthReference !== "boolean") throw Error("地球底图标记必须为布尔值");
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
        const earthReference = await options.decodeEarth(world, files);
        if ("assets" in options) await options.validateEarth?.(earthReference);
        return { earthReference };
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
    checkEarthFlag(state);
    if (upgradedFrom) delete state.engine;
    if (typeof validateState !== "function") throw new Error("缺少世界状态校验器");
    await validateState(state);
    if (!Array.isArray(world.people) || !Array.isArray(world.resources)) throw new Error("人物或资源清单无效");
    validatePeople(world.people, state, upgradedFrom);
    validateLayers(world);
    const rawPictures = (world as Manifest & {evidencePhotos?: unknown}).evidencePhotos;
    if (rawPictures !== undefined && rawPictures !== null) {
        if (typeof rawPictures !== "object" || Array.isArray(rawPictures) ||
            Object.values(rawPictures as Record<string, unknown>).some(v => typeof v !== "string")) {
            throw new Error("证据照片清单无效");
        }
    }
    const pictures = (rawPictures ?? undefined) as Record<string, string> | undefined;
    validatePhotoRefs(world.evidence, new Set(Object.keys(pictures ?? {})));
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
        if (meta.hash === state.creation?.pack.hash || meta.hash === state.humanEdit?.pack.hash) {
            if (meta.mime !== "application/octet-stream") throw new Error("创作底稿资源类型无效");
            const draft = await Creation.unpackAsset(blob);
            if (state.res != null && draft.W * 2 !== state.res) throw new Error("创作底稿与世界精度不一致");
        }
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
        await options.validateEarth?.(earthData);
    }
    for (const [blob, hash] of validated) {
        if (hash !== world.earthBase?.hash) await assets.put(blob, hash);
    }
    return { ...world, engineVersion, state, upgradedFrom, earthArchive, earthData };
}

// ---------- 完整世界数据包（FULL_EXPORT，与仓库快照共用编解码核心） ----------
// 配方包（FORMAT=5，上方 encode/decode）只带设定，导入后重推；数据包把推演完的
// 完整快照（经 WorldSnapshot.serialize 的可携带形态）连同城图布局与覆盖层
// （人物/标记/命名/证据/照片，全量进包，缺失会被用户当作导出缺陷）一起打包，
// 导入直接装载免推演。编解码核心归 WorldSnapshot（src/sim/world-snapshot.ts），
// 本节只负责文件形态：manifest + 分块 + 每块 SHA-256 校验。交接清单见 #35。

const PACK_LIMIT = 1024 * 1024 * 1024;
const PACK_FORMAT = 1;
const PACK_SCHEMA = "planet-world-pack";
const PACK_ALLOWED = /^(manifest\.json|body\.json|state\.json|overlays\.json|packed\/\d+\.bin|archives\/[a-z]+-\d+\.bin|cities\/\d+\.json|photos\/\d+\.bin|assets\/[a-f0-9]{64}\.bin)$/;
const HASH64 = /^[a-f0-9]{64}$/;

interface SnapshotSerializedLike {
    bodyEncoded: unknown;
    packed: { type: string; bytes: Blob }[];
    archives: Record<string, Blob[]>;
}

interface SnapshotCodecLike {
    serialize(world: Record<string, unknown>, options?: { includeTerrain?: boolean }): Promise<SnapshotSerializedLike>;
    deserialize(parts: SnapshotSerializedLike): Promise<Record<string, unknown>>;
}

export interface PackCityLayout {
    worldId: string;
    cityId: string;
    record: unknown;
}

// 覆盖层：推演完成后用户攒下的全部成果，必须全量进包（丢了会被用户当导出缺陷）。
// photos 按索引落块，id（证据文档内的照片编号）记在 manifest 覆盖层段里对位。
export interface PackPhoto {
    id: string;
    blob: Blob;
    mime?: string;
}

export interface PackAsset {
    hash: string;
    mime: string;
    blob: Blob;
}

export interface PackRecordMeta {
    name?: string;
    summary?: string;
    created?: number;
    ms?: number | null;
    builtin?: boolean;
    worldKey?: string;
    earthIdentity?: string;
}

export interface PackOverlays {
    people?: unknown[];
    markers?: unknown[];
    names?: Record<string, unknown>;
    customLabels?: unknown[];
    evidence?: unknown;
    photos?: PackPhoto[];
}

export interface PackOverlaysResult {
    people: unknown[];
    markers: unknown[];
    names: Record<string, unknown>;
    customLabels: unknown[];
    evidence: unknown;
    photos: PackPhoto[];
}

export interface PackMeta extends PackRecordMeta {
    engineVersion: string;
    rulesVersion: string;
    signature?: string;
    state?: unknown;
    assets?: PackAsset[];
    includeTerrain?: boolean;
    onProgress?: (stage: string, fraction: number) => void;
}

interface PackChunk {
    path: string;
    hash: string;
    size: number;
}

export interface PackManifest {
    schema: string;
    format: number;
    engineVersion: string;
    rulesVersion: string;
    signature: string | null;
    packedTypes: string[];
    archives: Record<string, number>;
    chunks: PackChunk[];
    cityLayouts: { worldId: string; cityId: string; path: string }[];
    overlays: { path: string; photos: { id: string; path: string; mime?: string }[] } | null;
    statePath?: string | null;
    assets?: { hash: string; mime: string; path: string }[];
    record?: PackRecordMeta | null;
    exported?: number;
}

export interface DecodeFullOptions {
    engineVersion?: string;
    rulesVersion?: string;
    onProgress?: (stage: string, fraction: number) => void;
}

export interface DecodeFullResult {
    world: Record<string, unknown>;
    cityLayouts: PackCityLayout[];
    overlays: PackOverlaysResult | null;
    manifest: PackManifest;
    state: unknown;
    assets: PackAsset[];
    record: PackRecordMeta | null;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

function readU16LE(view: Uint8Array, offset: number): number {
    return view[offset] | (view[offset + 1] << 8);
}

function readU32LE(view: Uint8Array, offset: number): number {
    return (view[offset] | (view[offset + 1] << 8) | (view[offset + 2] << 16) | (view[offset + 3] << 24)) >>> 0;
}

// 分流只读取中央目录、清单和声明的状态项。预判不能替代正式导入校验。
export async function inspectWorldFile(file: Blob): Promise<{ schema: string; state?: unknown } | null> {
    if (!file || file.size < 22) return null;
    const invalid = () => new Error("世界文件 ZIP 目录或状态项无效");
    if (file.size > PACK_LIMIT) throw invalid();
    const tailStart = Math.max(0, file.size - 65557);
    const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
    let end = tail.length - 22;
    while (end >= 0 && (readU32LE(tail, end) !== 0x06054b50 || end + 22 + readU16LE(tail, end + 20) !== tail.length)) end--;
    if (end < 0) return null;
    const count = readU16LE(tail, end + 10);
    const size = readU32LE(tail, end + 12);
    const start = readU32LE(tail, end + 16);
    if (readU32LE(tail, end + 4) || count !== readU16LE(tail, end + 8) || !count || count >= 65535 ||
        size > 16 * 1024 * 1024 || start + size !== tailStart + end) throw invalid();
    const cd = new Uint8Array(await file.slice(start, start + size).arrayBuffer());
    const entries = new Map<string, number>();
    let pos = 0;
    for (let n = 0; n < count; n++) {
        if (pos + 46 > size || readU32LE(cd, pos) !== 0x02014b50) throw invalid();
        const len = readU16LE(cd, pos + 28);
        const name = strFromU8(cd.subarray(pos + 46, pos + 46 + len));
        if (!name || entries.has(name)) throw invalid();
        entries.set(name, pos);
        pos += 46 + len + readU16LE(cd, pos + 30) + readU16LE(cd, pos + 32);
    }
    if (pos !== size || (entries.has("manifest.json") && entries.has("world.json"))) throw invalid();

    async function readJSON(name: string, expected?: { size: number; hash: string }) {
        const p = entries.get(name);
        if (p === undefined) throw invalid();
        const compressed = readU32LE(cd, p + 20), length = readU32LE(cd, p + 24);
        const expectedCrc = readU32LE(cd, p + 16);
        const offset = readU32LE(cd, p + 42), method = readU16LE(cd, p + 10);
        const budget = name === "world.json" ? LIMIT : 16 * 1024 * 1024;
        if (compressed > budget || length > budget ||
            offset + 30 > start || (method !== 0 && method !== 8) || (readU16LE(cd, p + 8) & 1)) throw invalid();
        const header = new Uint8Array(await file.slice(offset, offset + 30 + name.length).arrayBuffer());
        if (readU32LE(header, 0) !== 0x04034b50 || readU16LE(header, 8) !== method ||
            readU16LE(header, 26) !== name.length || strFromU8(header.subarray(30)) !== name) throw invalid();
        const at = offset + 30 + name.length + readU16LE(header, 28);
        if (at + compressed > start) throw invalid();
        const bytes = new Uint8Array(await file.slice(at, at + compressed).arrayBuffer());
        let plain = bytes;
        if (method === 8) {
            // 不按尚未经核验的目录大小一次性预分配。
            const parts: Uint8Array[] = [];
            let cursor = 0, done = false;
            const inflater = new Inflate((chunk, final) => {
                if (cursor + chunk.length > length) throw invalid();
                parts.push(chunk);
                cursor += chunk.length;
                done = final;
            });
            for (let i = 0; i < bytes.length; i += 8192) inflater.push(bytes.subarray(i, i + 8192), i + 8192 >= bytes.length);
            if (!done || cursor !== length) throw invalid();
            plain = new Uint8Array(length);
            let at = 0;
            for (const chunk of parts) { plain.set(chunk, at); at += chunk.length; }
        }
        if (plain.length !== length || crc32(plain) !== expectedCrc || (expected && (length !== expected.size || await sha256Hex(plain) !== expected.hash))) throw invalid();
        return JSON.parse(strFromU8(plain)) as unknown;
    }
    if (entries.has("world.json")) {
        const world = await readJSON("world.json") as Manifest | null;
        if (!world || typeof world !== "object" || Array.isArray(world) || typeof world.schema !== "string") throw invalid();
        return { schema: world.schema, state: world.state };
    }
    if (!entries.has("manifest.json")) return null;
    const manifest = await readJSON("manifest.json") as PackManifest | null;
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) || typeof manifest.schema !== "string") throw invalid();
    if (manifest.schema !== PACK_SCHEMA || !manifest.statePath) return { schema: manifest.schema };
    if (manifest.statePath !== "state.json" || !Array.isArray(manifest.chunks)) throw invalid();
    const chunk = manifest.chunks.find(c => c && c.path === manifest.statePath);
    if (!chunk) throw invalid();
    return { schema: manifest.schema, state: await readJSON(manifest.statePath, chunk) };
}

export async function peekSchema(file: Blob): Promise<string | null> {
    try { return (await inspectWorldFile(file))?.schema ?? null; }
    catch { return null; }
}

export async function encodeFull(
    world: Record<string, unknown>,
    meta: PackMeta,
    cityLayouts: PackCityLayout[],
    codec: SnapshotCodecLike,
    overlays?: PackOverlays,
): Promise<Blob> {
    if (!codec || typeof codec.serialize !== "function") throw new Error("完整快照编解码核心未加载");
    const report = (stage: string, fraction: number) => {
        try { meta.onProgress?.(stage, fraction); } catch { /* 进度回调异常不影响打包 */ }
    };
    report("数据包 · 序列化世界快照", 0.05);
    const parts = meta.includeTerrain
        ? await codec.serialize(world, { includeTerrain: true })
        : await codec.serialize(world);
    report("数据包 · 写入与校验分块", 0.4);
    const entries: Zippable = {};
    const chunks: PackChunk[] = [];
    const addFile = async (path: string, bytes: Uint8Array, store: boolean = false) => {
        entries[path] = [bytes, { level: store ? 0 : 1 }];
        chunks.push({ path, hash: await sha256Hex(bytes), size: bytes.byteLength });
    };
    const state = meta.state as (WorldState & {seed?:number; codeMount?:{codeKey:string}}) | undefined;
    if (state) checkEarthFlag(state);
    const cfg = world["cfg"] as {codeKey?: string; seed?: number} | undefined;
    // 快照编码器会剥离 cfg。代码世界将实际运行身份同快照正文一起校验，不能只信任外部 state。
    if (state?.codeMount && (!meta.signature || !meta.worldKey || cfg?.codeKey !== state.codeMount.codeKey || cfg?.seed !== state.seed))
        throw Error("代码世界与实际运行快照不一致");
    const body = state?.codeMount ? {snapshot: parts.bodyEncoded, binding: {
        codeKey: cfg?.codeKey, seed: cfg?.seed, worldKey: meta.worldKey, signature: meta.signature
    }} : parts.bodyEncoded;
    await addFile("body.json", strToU8(JSON.stringify(body)), false);
    let statePath: string | null = null;
    if (meta.state !== undefined) {
        statePath = "state.json";
        await addFile(statePath, strToU8(JSON.stringify(meta.state)), false);
    }
    const packedTypes: string[] = [];
    const totalPacked = parts.packed.length;
    for (let i = 0; i < totalPacked; i++) {
        packedTypes.push(parts.packed[i].type);
        await addFile(`packed/${i}.bin`, new Uint8Array(await parts.packed[i].bytes.arrayBuffer()), true);
        if (totalPacked > 0 && (i % 8 === 7 || i + 1 === totalPacked)) {
            report(`数据包 · 校验大数组分块 (${i + 1}/${totalPacked})`, 0.4 + 0.3 * ((i + 1) / totalPacked));
        }
    }
    const archives: Record<string, number> = {};
    for (const name of Object.keys(parts.archives).sort()) {
        const blobs = parts.archives[name];
        archives[name] = blobs.length;
        for (let i = 0; i < blobs.length; i++) await addFile(`archives/${name}-${i}.bin`, new Uint8Array(await blobs[i].arrayBuffer()), true);
    }
    report("数据包 · 写入原图、城图与覆盖层", 0.74);
    const assetRefs: { hash: string; mime: string; path: string }[] = [];
    if (meta.assets?.length) {
        const seenAssets = new Set<string>();
        for (const asset of meta.assets) {
            if (!asset || typeof asset.hash !== "string" || !HASH64.test(asset.hash) || typeof asset.mime !== "string" || !(asset.blob instanceof Blob)) {
                throw new Error("世界数据包中的附带原图资产无效");
            }
            if (seenAssets.has(asset.hash)) continue;
            seenAssets.add(asset.hash);
            const path = `assets/${asset.hash}.bin`;
            const assetBytes = new Uint8Array(await asset.blob.arrayBuffer());
            const actualHash = await sha256Hex(assetBytes);
            if (actualHash !== asset.hash) throw new Error("附带原图资产内容与摘要不符：" + asset.hash);
            entries[path] = [assetBytes, { level: 0 }];
            chunks.push({ path, hash: actualHash, size: assetBytes.byteLength });
            assetRefs.push({ hash: asset.hash, mime: asset.mime, path });
        }
    }
    const cityRefs: PackManifest["cityLayouts"] = [];
    for (let i = 0; i < cityLayouts.length; i++) {
        const path = `cities/${i}.json`;
        await addFile(path, strToU8(JSON.stringify(cityLayouts[i].record)), false);
        cityRefs.push({ worldId: cityLayouts[i].worldId, cityId: cityLayouts[i].cityId, path });
    }
    let overlaysRef: PackManifest["overlays"] = null;
    if (overlays) {
        const photos = overlays.photos ?? [];
        const photoRefs: { id: string; path: string; mime?: string }[] = [];
        for (let i = 0; i < photos.length; i++) {
            if (typeof photos[i].id !== "string") throw new Error("覆盖层照片缺少编号");
            const path = `photos/${i}.bin`;
            await addFile(path, new Uint8Array(await photos[i].blob.arrayBuffer()), true);
            const ref: { id: string; path: string; mime?: string } = { id: photos[i].id, path };
            const photoMime = photos[i].mime;
            if (typeof photoMime === "string" && photoMime) ref.mime = photoMime;
            photoRefs.push(ref);
        }
        checkLabelCount(overlays.customLabels);
        const overlaysDoc = {
            people: overlays.people ?? [],
            markers: overlays.markers ?? [],
            names: overlays.names ?? {},
            customLabels: overlays.customLabels ?? [],
            evidence: overlays.evidence ?? null,
            photoIds: photos.map(p => p.id),
        };
        await addFile("overlays.json", strToU8(JSON.stringify(overlaysDoc)), false);
        overlaysRef = { path: "overlays.json", photos: photoRefs };
    }
    const recordMeta: PackRecordMeta = {};
    if (typeof meta.name === "string" && meta.name) recordMeta.name = meta.name;
    if (typeof meta.summary === "string") recordMeta.summary = meta.summary;
    if (typeof meta.created === "number" && Number.isFinite(meta.created)) recordMeta.created = meta.created;
    if (meta.ms !== undefined) recordMeta.ms = meta.ms;
    if (meta.builtin !== undefined) recordMeta.builtin = !!meta.builtin;
    if (typeof meta.worldKey === "string" && meta.worldKey) recordMeta.worldKey = meta.worldKey;
    if (meta.earthIdentity) recordMeta.earthIdentity = meta.earthIdentity;
    const hasRecordMeta = Object.keys(recordMeta).length > 0;
    const manifest: PackManifest = {
        schema: PACK_SCHEMA, format: PACK_FORMAT,
        engineVersion: meta.engineVersion, rulesVersion: meta.rulesVersion,
        signature: meta.signature ?? null,
        packedTypes, archives, chunks, cityLayouts: cityRefs, overlays: overlaysRef,
        ...(statePath ? { statePath } : {}),
        ...(assetRefs.length ? { assets: assetRefs } : {}),
        ...(hasRecordMeta ? { record: recordMeta, exported: Date.now() } : {}),
    };
    const header = strToU8(JSON.stringify(manifest));
    if (chunks.length >= 65534 || chunks.reduce((total, chunk) => total + chunk.size, header.length) > PACK_LIMIT)
        throw Error("世界数据包条目过多或展开后超过 1 GB 上限");
    entries["manifest.json"] = [header, { level: 1 }];
    report("数据包 · 封装 ZIP 归档", 0.85);
    // 完整数据包本身在推演 Worker 中打包，使用 zipSync 避免在 Safari / Android WebView / 无嵌套 Worker 环境下触发 fflate 创建子 Worker 失败。
    const bytes = zipSync(entries, { level: 1 });
    if (bytes.byteLength > PACK_LIMIT) throw new Error("世界数据包超过 1 GB 上限");
    report("数据包 · 打包完成", 1);
    return new Blob([bytes as BlobPart], { type: "application/zip" });
}

const ARCHIVE_KEY_RE = /^[a-z]+$/;
const FORBIDDEN_ARCHIVE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const CRC32_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
    }
    return t;
})();

function crc32(bytes: Uint8Array): number {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.byteLength; i++) {
        c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

// 纯迭代零递归 ZIP 解包器：专为完整世界数据包（数千分块、百兆级）设计。
// fflate.Unzip.push 对每个条目进行两次同步递归，在 Web Worker 较小的调用栈中遇到 1500+ 分块会爆栈；
// 这里直接遍历中央目录并按条目流式 Inflate，递归深度恒为 O(1)，同时保留路径白名单、防重复、防 ZIP 炸弹限额校验。
function unpackFullPack(
    bytes: Uint8Array,
    allowed: RegExp,
    limit: number,
    onProgress?: (fraction: number) => void,
): Unzipped {
    if (bytes.byteLength < 22) throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
    const minEocd = Math.max(0, bytes.byteLength - 65557);
    let eocdPos = -1;
    for (let i = bytes.byteLength - 22; i >= minEocd; i--) {
        if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
            const commentLen = readU16LE(bytes, i + 20);
            if (i + 22 + commentLen === bytes.byteLength) {
                eocdPos = i;
                break;
            }
        }
    }
    if (eocdPos < 0) throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
    const diskMeta = readU32LE(bytes, eocdPos + 4);
    const entryOnDisk = readU16LE(bytes, eocdPos + 8);
    const entryTotal = readU16LE(bytes, eocdPos + 10);
    const cdSize = readU32LE(bytes, eocdPos + 12);
    const cdOffset = readU32LE(bytes, eocdPos + 16);
    if (diskMeta !== 0 || entryTotal === 0 || entryTotal >= 0xffff || entryOnDisk !== entryTotal ||
        cdSize === 0xffffffff || cdOffset === 0xffffffff || cdOffset + cdSize !== eocdPos) {
        throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
    }
    const files: Unzipped = Object.create(null);
    const seen = new Set<string>();
    let total = 0;
    let pos = cdOffset;
    const cdEnd = cdOffset + cdSize;
    let count = 0;
    while (pos < cdEnd) {
        if (pos + 46 > cdEnd || readU32LE(bytes, pos) !== 0x02014b50) {
            throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
        }
        const flags = readU16LE(bytes, pos + 8);
        const method = readU16LE(bytes, pos + 10);
        const expectedCrc = readU32LE(bytes, pos + 16);
        const compSize = readU32LE(bytes, pos + 20);
        const uncompSize = readU32LE(bytes, pos + 24);
        const nameLen = readU16LE(bytes, pos + 28);
        const extraLen = readU16LE(bytes, pos + 30);
        const commentLen = readU16LE(bytes, pos + 32);
        const localOffset = readU32LE(bytes, pos + 42);
        if ((flags & 1) !== 0) {
            throw new Error("无法读取世界存档 ZIP，不支持加密压缩包");
        }
        if (compSize === 0xffffffff || uncompSize === 0xffffffff || uncompSize > limit) {
            throw new Error("世界文件大小或资源路径无效");
        }
        if (pos + 46 + nameLen + extraLen + commentLen > cdEnd) {
            throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
        }
        const name = strFromU8(bytes.subarray(pos + 46, pos + 46 + nameLen));
        pos += 46 + nameLen + extraLen + commentLen;
        if (seen.has(name) || !allowed.test(name)) {
            throw new Error("世界文件大小或资源路径无效");
        }
        seen.add(name);
        if (localOffset + 30 > cdOffset || readU32LE(bytes, localOffset) !== 0x04034b50) {
            throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
        }
        const lhFlags = readU16LE(bytes, localOffset + 6);
        const lhMethod = readU16LE(bytes, localOffset + 8);
        const lhCrc = readU32LE(bytes, localOffset + 14);
        const lhCompSize = readU32LE(bytes, localOffset + 18);
        const lhUncompSize = readU32LE(bytes, localOffset + 22);
        const lhNameLen = readU16LE(bytes, localOffset + 26);
        const lhExtraLen = readU16LE(bytes, localOffset + 28);
        if ((lhFlags & 1) !== 0 || lhMethod !== method || lhNameLen !== nameLen) {
            throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
        }
        const hasDataDesc = (lhFlags & 8) !== 0;
        if (!hasDataDesc) {
            if (lhCompSize !== compSize || lhUncompSize !== uncompSize || lhCrc !== expectedCrc) {
                throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
            }
        } else {
            if ((lhCompSize !== 0 && lhCompSize !== compSize)
                || (lhUncompSize !== 0 && lhUncompSize !== uncompSize)
                || (lhCrc !== 0 && lhCrc !== expectedCrc)) {
                throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
            }
        }
        const dataStart = localOffset + 30 + lhNameLen + lhExtraLen;
        const dataEnd = dataStart + compSize;
        if (dataStart > cdOffset || dataEnd > cdOffset || strFromU8(bytes.subarray(localOffset + 30, localOffset + 30 + lhNameLen)) !== name) {
            throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
        }
        let out: Uint8Array<ArrayBuffer>;
        if (method === 0) {
            if (compSize !== uncompSize) {
                throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
            }
            total += compSize;
            if (total > limit || compSize > limit) throw new Error("世界文件大小或资源路径无效");
            out = bytes.slice(dataStart, dataEnd);
        } else if (method === 8) {
            const parts: Uint8Array[] = [];
            let entrySize = 0;
            let finished = false;
            const infl = new Inflate((chunk, final) => {
                total += chunk.byteLength;
                entrySize += chunk.byteLength;
                if (total > limit || entrySize > limit || entrySize > uncompSize) {
                    throw new AbortUnzipError("世界文件大小或资源路径无效");
                }
                if (chunk.byteLength) parts.push(chunk);
                if (final) finished = true;
            });
            try {
                const STEP = 256 * 1024;
                if (compSize === 0) {
                    infl.push(new Uint8Array(0), true);
                } else {
                    for (let off = dataStart; off < dataEnd; off += STEP) {
                        const end = Math.min(off + STEP, dataEnd);
                        infl.push(bytes.subarray(off, end), end >= dataEnd);
                    }
                }
            } catch (err: unknown) {
                if (err instanceof AbortUnzipError) throw new Error(err.message);
                throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
            }
            if (!finished || entrySize !== uncompSize) throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
            out = new Uint8Array(entrySize);
            let outOff = 0;
            for (const part of parts) {
                out.set(part, outOff);
                outOff += part.byteLength;
            }
        } else {
            throw new Error("无法读取世界存档 ZIP，不支持的压缩方式");
        }
        if (crc32(out) !== expectedCrc) {
            throw new Error("无法读取世界存档 ZIP，分块 CRC 校验失败：" + name);
        }
        files[name] = out;
        count++;
        if (onProgress && entryTotal > 0 && (count % 64 === 0 || pos >= cdEnd)) {
            onProgress(Math.min(1, count / entryTotal));
        }
    }
    if (pos !== cdEnd || count !== entryTotal) {
        throw new Error("无法读取世界存档 ZIP，文件可能不完整或已损坏");
    }
    return files;
}

export async function decodeFull(
    file: Blob,
    codec: SnapshotCodecLike,
    options: DecodeFullOptions = {},
): Promise<DecodeFullResult> {
    if (!codec || typeof codec.deserialize !== "function") throw new Error("完整快照编解码核心未加载");
    if (!file.size || file.size > PACK_LIMIT) throw new Error("世界数据包过大或为空");
    const report = (stage: string, fraction: number) => {
        try { options.onProgress?.(stage, fraction); } catch { /* 进度回调异常不影响解包 */ }
    };
    report("数据包 · 解压归档文件", 0.08);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const files = unpackFullPack(bytes, PACK_ALLOWED, PACK_LIMIT, p => {
        report("数据包 · 解压归档文件", 0.08 + 0.16 * p);
    });
    if (!files["manifest.json"]) throw new Error("数据包里缺少清单");
    let manifest: PackManifest;
    try {
        manifest = JSON.parse(strFromU8(files["manifest.json"])) as PackManifest;
    } catch {
        throw new Error("数据包清单无法读取");
    }
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)
        || manifest.schema !== PACK_SCHEMA || manifest.format !== PACK_FORMAT
        || typeof manifest.engineVersion !== "string" || typeof manifest.rulesVersion !== "string"
        || !Array.isArray(manifest.packedTypes) || manifest.packedTypes.some(t => typeof t !== "string")
        || !manifest.archives || typeof manifest.archives !== "object" || Array.isArray(manifest.archives)
        || Object.entries(manifest.archives).some(([name, n]) => !ARCHIVE_KEY_RE.test(name) || FORBIDDEN_ARCHIVE_KEYS.has(name) || !Number.isInteger(n) || (n as number) < 0)
        || !Array.isArray(manifest.chunks) || !Array.isArray(manifest.cityLayouts)) {
        throw new Error("世界数据包格式无效");
    }
    if (options.engineVersion && manifest.engineVersion !== options.engineVersion) {
        throw new Error(`此数据包使用其他引擎版本（${manifest.engineVersion}），请用对应版本打开`);
    }
    if (options.rulesVersion && manifest.rulesVersion !== options.rulesVersion) {
        throw new Error(`此数据包使用其他规则版本（${manifest.rulesVersion}），请用对应版本打开`);
    }
    report("数据包 · 逐块校验完整性", 0.25);
    const expected = new Set<string>(["manifest.json"]);
    const chunkHashByPath = new Map<string, string>();
    const totalChunks = manifest.chunks.length;
    for (let idx = 0; idx < totalChunks; idx++) {
        const chunk = manifest.chunks[idx];
        if (!chunk || typeof chunk.path !== "string" || !PACK_ALLOWED.test(chunk.path) || chunk.path === "manifest.json"
            || !HASH64.test(chunk.hash ?? "") || !Number.isInteger(chunk.size) || chunk.size < 0) {
            throw new Error("数据包清单中的分块记录无效");
        }
        if (expected.has(chunk.path)) throw new Error("数据包清单中有重复分块：" + chunk.path);
        expected.add(chunk.path);
        const content = files[chunk.path];
        if (!content) throw new Error("数据包缺少分块：" + chunk.path);
        if (content.byteLength !== chunk.size) throw new Error("数据包分块大小不符：" + chunk.path);
        if (await sha256Hex(content) !== chunk.hash) throw new Error("数据包分块校验失败：" + chunk.path);
        chunkHashByPath.set(chunk.path, chunk.hash);
        if (totalChunks > 0 && (idx % 10 === 9 || idx + 1 === totalChunks)) {
            report(`数据包 · 校验分块 (${idx + 1}/${totalChunks})`, 0.25 + 0.35 * ((idx + 1) / totalChunks));
        }
    }
    for (const name of Object.keys(files)) {
        if (!expected.has(name)) throw new Error("数据包含有未登记的分块：" + name);
    }
    if (!files["body.json"]) throw new Error("数据包缺少快照正文");
    let bodyEncoded: unknown;
    try {
        bodyEncoded = JSON.parse(strFromU8(files["body.json"]));
    } catch {
        throw new Error("数据包快照正文无法读取");
    }
    const claimedPaths = new Set<string>(["manifest.json", "body.json"]);
    let state: unknown = null;
    if (manifest.statePath !== undefined && manifest.statePath !== null) {
        if (manifest.statePath !== "state.json" || !expected.has(manifest.statePath) || claimedPaths.has(manifest.statePath)) {
            throw new Error("数据包世界设定引用无效");
        }
        claimedPaths.add(manifest.statePath);
        try {
            state = JSON.parse(strFromU8(files[manifest.statePath]));
        } catch {
            throw new Error("数据包世界设定无法读取");
        }
    }
    const assets: PackAsset[] = [];
    if (manifest.assets !== undefined) {
        if (!Array.isArray(manifest.assets)) throw new Error("数据包附带原图清单无效");
        for (const ref of manifest.assets) {
            if (!ref || typeof ref.hash !== "string" || !HASH64.test(ref.hash) || typeof ref.mime !== "string"
                || typeof ref.path !== "string" || !ref.path.startsWith("assets/") || claimedPaths.has(ref.path)
                || !expected.has(ref.path) || chunkHashByPath.get(ref.path) !== ref.hash) {
                throw new Error("数据包附带原图引用无效：" + String(ref?.path ?? ""));
            }
            claimedPaths.add(ref.path);
            const content = files[ref.path];
            if (!content) throw new Error("数据包缺少附带原图：" + ref.path);
            assets.push({ hash: ref.hash, mime: ref.mime, blob: new Blob([content as BlobPart], { type: ref.mime }) });
        }
    }
    const settings = state as (WorldState & {seed?: number; codeMount?: {codeKey?: string}}) | null;
    if (settings) {
        checkEarthFlag(settings);
        if (manifest.record?.builtin !== undefined && manifest.record.builtin !== (settings.earthReference === true && !settings.codeMount))
            throw Error("地球存档类型与世界设定不符");
        const actual = new Map(assets.map(asset => [asset.hash, asset]));
        if (actual.size !== assets.length) throw Error("完整包原图重复");
        for (const meta of imageResources(settings).values()) {
            const resource = actual.get(meta.hash);
            if (!resource || resource.mime !== meta.mime || resource.blob.size !== meta.byteLength) throw Error("完整包缺少匹配的世界资源：" + meta.hash);
        }
    }
    const envelope = bodyEncoded as {binding?:{codeKey?:string;seed?:number;worldKey?:string;signature?:string};snapshot?:unknown};
    if (settings?.codeMount || (envelope?.binding && Object.hasOwn(envelope, "snapshot"))) {
        const identity = envelope?.binding;
        if (!identity || !settings?.codeMount || !HASH64.test(identity.codeKey ?? "") || !identity.worldKey || !identity.signature ||
            identity.codeKey !== settings.codeMount.codeKey || identity.worldKey !== manifest.record?.worldKey ||
            identity.signature !== manifest.signature || identity.seed !== settings.seed || manifest.record.builtin !== false)
            throw Error("代码快照归属与世界记录不一致");
        bodyEncoded = envelope.snapshot;
    }
    const packed: SnapshotSerializedLike["packed"] = manifest.packedTypes.map((type, i) => {
        const content = files[`packed/${i}.bin`];
        if (!content) throw new Error(`数据包缺少大数组分块：packed/${i}.bin`);
        return { type, bytes: new Blob([content as BlobPart]) };
    });
    const archives: Record<string, Blob[]> = Object.create(null);
    for (const [name, count] of Object.entries(manifest.archives)) {
        if (!ARCHIVE_KEY_RE.test(name) || FORBIDDEN_ARCHIVE_KEYS.has(name)) {
            throw new Error("世界数据包格式无效");
        }
        const blobs: Blob[] = [];
        for (let i = 0; i < count; i++) {
            const content = files[`archives/${name}-${i}.bin`];
            if (!content) throw new Error(`数据包缺少日志分块：archives/${name}-${i}.bin`);
            blobs.push(new Blob([content as BlobPart]));
        }
        archives[name] = blobs;
    }
    const cityLayouts: PackCityLayout[] = [];
    const cityIds = new Set<string>();
    for (const ref of manifest.cityLayouts) {
        if (!ref || typeof ref.worldId !== "string" || typeof ref.cityId !== "string" || typeof ref.path !== "string"
            || !ref.path.startsWith("cities/") || claimedPaths.has(ref.path) || !expected.has(ref.path)) {
            throw new Error("数据包城图布局引用无效");
        }
        claimedPaths.add(ref.path);
        try {
            const row = JSON.parse(strFromU8(files[ref.path])) as { worldId?: string; cityId?: string };
            if (!row || typeof row !== "object" || Array.isArray(row) || !ref.cityId || cityIds.has(ref.cityId) ||
                (manifest.record?.worldKey && ref.worldId !== "planet-" + manifest.record.worldKey.replace(/[^\w-]/g, "_")) ||
                (row.worldId !== undefined && row.worldId !== ref.worldId) || (row.cityId !== undefined && row.cityId !== ref.cityId))
                throw Error("城图归属无效");
            cityIds.add(ref.cityId);
            cityLayouts.push({worldId: ref.worldId, cityId: ref.cityId, record: row});
        } catch {
            throw new Error("数据包城图布局无法读取：" + ref.path);
        }
    }
    let overlays: PackOverlaysResult | null = null;
    const overlaysRef = manifest.overlays;
    if (overlaysRef !== null && overlaysRef !== undefined) {
        if (typeof overlaysRef !== "object" || Array.isArray(overlaysRef)
            || overlaysRef.path !== "overlays.json" || claimedPaths.has(overlaysRef.path) || !expected.has(overlaysRef.path)
            || !Array.isArray(overlaysRef.photos)
            || overlaysRef.photos.some(p => !p || typeof p.id !== "string" || typeof p.path !== "string"
                || !p.path.startsWith("photos/") || !expected.has(p.path))) {
            throw new Error("数据包覆盖层引用无效");
        }
        claimedPaths.add(overlaysRef.path);
        const ids = new Set(overlaysRef.photos.map(ref => ref.id));
        if (ids.size !== overlaysRef.photos.length || ids.has("")) throw Error("照片编号为空或重复");
        for (const p of overlaysRef.photos) {
            if (claimedPaths.has(p.path)) throw new Error("数据包覆盖层引用无效");
            claimedPaths.add(p.path);
        }
        let doc: Record<string, unknown>;
        try {
            doc = JSON.parse(strFromU8(files[overlaysRef.path])) as Record<string, unknown>;
        } catch {
            throw new Error("数据包覆盖层无法读取");
        }
        if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new Error("数据包覆盖层无法读取");
        if (!Array.isArray(doc["people"])) throw Error("覆盖层人物无效");
        validateLayers(doc as Pick<WorldRecord, "markers" | "customLabels" | "names" | "evidence">);
        validatePhotoRefs(doc["evidence"], ids);
        const photos: PackPhoto[] = overlaysRef.photos.map(ref => {
            const content = files[ref.path];
            if (!content) throw new Error("数据包缺少照片分块：" + ref.path);
            const photo: PackPhoto = { id: ref.id, blob: new Blob([content as BlobPart], ref.mime ? { type: ref.mime } : undefined) };
            if (typeof ref.mime === "string" && ref.mime) photo.mime = ref.mime;
            return photo;
        });
        overlays = {
            people: Array.isArray(doc["people"]) ? doc["people"] as unknown[] : [],
            markers: Array.isArray(doc["markers"]) ? doc["markers"] as unknown[] : [],
            names: doc["names"] && typeof doc["names"] === "object" && !Array.isArray(doc["names"]) ? doc["names"] as Record<string, unknown> : {},
            customLabels: Array.isArray(doc["customLabels"]) ? doc["customLabels"] as unknown[] : [],
            evidence: doc["evidence"] ?? null,
            photos,
        };
    }
    const record: PackRecordMeta | null = manifest.record && typeof manifest.record === "object" && !Array.isArray(manifest.record)
        ? manifest.record
        : null;
    report("数据包 · 还原世界快照", 0.65);
    const world = await codec.deserialize({ bodyEncoded, packed, archives });
    report("数据包 · 校验与还原完成", 1);
    return { world, cityLayouts, overlays, manifest, state, assets, record };
}
