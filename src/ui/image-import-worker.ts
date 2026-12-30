/* 图像解码、高程估算和 PNG 编码都在独立线程完成。 */
'use strict';
declare function importScripts(...urls: string[]): void;
interface DecodedImage {
    width: number;
    height: number;
    bitDepth: number;
    data: Uint8Array | Uint16Array | Uint8ClampedArray;
}
declare const ImageHeightmap: {
    convert(decoded: DecodedImage, grid: unknown, method: unknown): { width: number; height: number; gray: Uint16Array; [key: string]: unknown };
};
importScripts('assets/png-decoder-libs.js?build=180010', 'png-decoder.js?build=180010', '../core/image-heightmap.js?build=180010');
interface ImageWorkerScope {
    postMessage(msg: unknown, transfer?: Transferable[]): void;
}
function isImageWorkerScope(s: unknown): s is ImageWorkerScope {
    return typeof s === 'object' && s !== null && 'postMessage' in s;
}
const workerOut: ImageWorkerScope = isImageWorkerScope(self) ? self : { postMessage() { } };
const progress = (message: string) => workerOut.postMessage({ type: 'progress', message });
const checkSize = (width: number, height: number, bitDepth = 8) => {
    const pixelLimit = bitDepth === 16 ? 33554432 : 67108864;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 4 || height < 2 || width > 16384 || height > 16384 || width * height > pixelLimit)
        throw new Error(bitDepth === 16
            ? '16 位图片尺寸须在 4×2 至 16384×16384 之间，且不超过 3355 万像素（如 8192×4096）。'
            : '图片尺寸须在 4×2 至 16384×16384 之间，且不超过 6400 万像素。');
};
function mimeOf(b: Uint8Array) {
    if (b.length >= 24 && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71 && b[4] === 13 && b[5] === 10 && b[6] === 26 && b[7] === 10)
        return 'image/png';
    if (b[0] === 255 && b[1] === 216 && b[2] === 255)
        return 'image/jpeg';
    if (b[0] === 66 && b[1] === 77)
        return 'image/bmp';
    if (b.length >= 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP')
        return 'image/webp';
    throw new Error('无法读取这张图片，请选择 PNG、JPG、WebP 或 BMP 文件。');
}
// 解码前直接读取位图头宽高，防止高压缩超大尺寸 JPG/WebP/BMP 解码时把 Worker 撑爆 OOM。
function probeHeaderSize(bytes: Uint8Array, mime: string): [number, number] | null {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (mime === 'image/bmp') {
        if (bytes.length < 18) return null;
        const dibSize = view.getUint32(14, true);
        if (dibSize === 12) {
            if (bytes.length < 22) return null;
            const w = view.getUint16(18, true);
            const h = view.getUint16(20, true);
            return w > 0 && h > 0 ? [w, h] : null;
        }
        if (bytes.length < 26) return null;
        const w = Math.abs(view.getInt32(18, true));
        const h = Math.abs(view.getInt32(22, true));
        return w > 0 && h > 0 ? [w, h] : null;
    }
    if (mime === 'image/jpeg') {
        let i = 2;
        while (i + 4 < bytes.length) {
            if (bytes[i] !== 0xff) break;
            while (i < bytes.length && bytes[i] === 0xff) i++;
            if (i >= bytes.length) break;
            const marker = bytes[i++];
            if (marker === 0xd9 || marker === 0xda) break;
            if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
            if (i + 2 > bytes.length) break;
            const segLen = view.getUint16(i, false);
            if (segLen < 2 || i + segLen > bytes.length) break;
            const isSOF = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
            if (isSOF && segLen >= 7) {
                const h = view.getUint16(i + 3, false);
                const w = view.getUint16(i + 5, false);
                if (w > 0 && h > 0) return [w, h];
            }
            i += segLen;
        }
        return null;
    }
    if (mime === 'image/webp' && bytes.length >= 30) {
        const tag = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
        if (tag === 'VP8X') {
            const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
            const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
            return [w, h];
        }
        if (tag === 'VP8 ' && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
            const w = view.getUint16(26, true) & 0x3fff;
            const h = view.getUint16(28, true) & 0x3fff;
            return w > 0 && h > 0 ? [w, h] : null;
        }
        if (tag === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
            const bits = view.getUint32(21, true);
            const w = 1 + (bits & 0x3fff);
            const h = 1 + ((bits >>> 14) & 0x3fff);
            return [w, h];
        }
    }
    return null;
}
self.onmessage = async (event: MessageEvent) => {
    const { file, grid, method } = event.data;
    try {
        progress('正在读取图片…');
        const bytes = new Uint8Array(await file.arrayBuffer()), mime = mimeOf(bytes);
        let decoded: DecodedImage | undefined;
        if (mime === 'image/png') {
            if (bytes.length < 33)
                throw new Error('PNG 文件不完整或已损坏，请更换有效的图片。');
            const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
            if (header.getUint32(8) !== 13 || bytes[12] !== 73 || bytes[13] !== 72 || bytes[14] !== 68 || bytes[15] !== 82)
                throw new Error('PNG 文件头无效或已损坏，请更换有效的图片。');
            const bitDepth = bytes[24];
            checkSize(header.getUint32(16), header.getUint32(20), bitDepth === 16 ? 16 : 8);
            if (bitDepth >= 8) {
                try {
                    decoded = PngDecoder.rgba(bytes) as DecodedImage;
                }
                catch {
                    throw new Error('PNG 图片已损坏或格式不受支持，请更换有效的图片。');
                }
            }
        } else {
            const pre = probeHeaderSize(bytes, mime);
            if (pre) checkSize(pre[0], pre[1]);
        }
        // 低位索引/交错图片交给浏览器解码；8/16 位 PNG 保留原整数采样。
        if (!decoded) {
            if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function')
                throw new Error('当前浏览器不支持后台图片处理，请更新浏览器或系统 WebView 后重试。');
            let bitmap: ImageBitmap;
            try {
                bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
            }
            catch {
                throw new Error('图片文件已损坏或无法解码，请更换完整的 PNG、JPG、WebP 或 BMP 图片。');
            }
            let canvas: OffscreenCanvas | null = null;
            try {
                checkSize(bitmap.width, bitmap.height);
                canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (!ctx)
                    throw new Error('当前浏览器无法创建后台画布上下文。');
                ctx.drawImage(bitmap, 0, 0);
                decoded = { width: bitmap.width, height: bitmap.height, bitDepth: 8, data: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data };
            }
            finally {
                if (canvas) {
                    canvas.width = 0;
                    canvas.height = 0;
                }
                bitmap.close();
            }
        }
        progress('正在识别海陆并估算高程…');
        const result = ImageHeightmap.convert(decoded, grid, method);
        progress('正在生成高度图…');
        const png = PngDecoder.encodeHeightmap(result.width, result.height, result.gray);
        workerOut.postMessage({ ...result, type: 'ready', bytes: png, mime, sourceWidth: decoded.width, sourceHeight: decoded.height }, [png.buffer, result.gray.buffer]);
    }
    catch (error: unknown) {
        const message = error instanceof Error && error.message ? error.message : '图片处理失败，请更换图片重试。';
        workerOut.postMessage({ type: 'error', message });
    }
};
