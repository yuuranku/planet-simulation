type MapImageFormat = "png" | "jpg" | "webp";
type CanvasImageFormat = Exclude<MapImageFormat, "png">;

const mapImageFormats = {
    png: { label: "PNG", mime: "image/png" },
    jpg: { label: "JPG", mime: "image/jpeg", quality: .92 },
    webp: { label: "WebP", mime: "image/webp", quality: .9 },
} as const;

function mapImageFormat(value: unknown): MapImageFormat {
    return value === "jpg" || value === "webp" ? value : "png";
}

function mapImageLimits(format: MapImageFormat) {
    const device = navigator as Navigator & { readonly deviceMemory?: number };
    const android = Boolean((window as Window & { readonly AndroidDownload?: object }).AndroidDownload);
    const smallerCanvas = android || (device.deviceMemory ?? 4) < 4;
    // The PNG encoder streams strips. Browser JPG and WebP encoders retain a full RGBA canvas.
    return {
        side: format === "webp" ? 16383 : 32767,
        pixels: format === "png" ? Infinity : (smallerCanvas ? 24 : 64) * 1024 * 1024,
    };
}

function encodeMapImage(canvas: HTMLCanvasElement, format: CanvasImageFormat): Promise<Blob> {
    const { label, mime, quality } = mapImageFormats[format];
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => {
            if (!blob?.size) {
                reject(new Error(`无法生成 ${label} 图片，请降低分辨率后重试`));
                return;
            }
            if (blob.type !== mime) {
                reject(new Error(`当前浏览器无法编码 ${label}，请选择 PNG`));
                return;
            }
            resolve(blob);
        }, mime, quality);
    });
}

const mapImageExport = {
    formats: mapImageFormats,
    normalize: mapImageFormat,
    limits: mapImageLimits,
    encode: encodeMapImage,
};

interface Window {
    readonly MapImageExport: typeof mapImageExport;
}

Object.defineProperty(window, "MapImageExport", { value: mapImageExport });
