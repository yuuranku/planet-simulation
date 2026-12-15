// PNG 解码/编码自有段：从原打包文件 png-decoder.js 切出（2026-12-15）。
// 第三方段（fflate/iobuffer/fast-png）在静态文件 site/engine/app/assets/png-decoder-libs.js，
// 加载顺序：先 libs 后本文件（见 index.html 与 image-import-worker 的 importScripts）。
declare const PngLibs: any;
var PngDecoder: any = (function () {
  'use strict';
  const { decodePng, encodePng, convertIndexedToRgb }: any = PngLibs;

  function rgba(bytes: any): any {
    const header = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (header.length >= 29 && header[24] < 8 && header[28] === 1) throw new Error("低位深交错 PNG 需要浏览器图片解码。");
    const png = decodePng(bytes, { checkCrc: true });
    const bitDepth = png.depth === 16 ? 16 : 8, max2 = 2 ** bitDepth - 1;
    const out = bitDepth === 16 ? new Uint16Array(png.width * png.height * 4) : new Uint8Array(png.width * png.height * 4);
    const paletteData = png.palette ? convertIndexedToRgb(png) : null;
    const paletteChannels = png.palette && png.palette[0].length;
    const packedStride = Math.ceil(png.width * png.depth / 8), sampleMask = (1 << png.depth) - 1;
    for (let i = 0; i < png.width * png.height; i++) {
      const s = i * png.channels, d = i * 4;
      if (paletteData) {
        const p = i * paletteChannels;
        out[d] = paletteData[p];
        out[d + 1] = paletteData[p + 1];
        out[d + 2] = paletteData[p + 2];
        out[d + 3] = paletteChannels === 4 ? paletteData[p + 3] : max2;
      } else if (png.depth < 8) {
        const x = i % png.width, y = Math.floor(i / png.width), bit = x * png.depth;
        const sample = png.data[y * packedStride + (bit >> 3)] >> 8 - png.depth - (bit & 7) & sampleMask;
        out[d] = out[d + 1] = out[d + 2] = Math.round(sample * 255 / sampleMask);
        out[d + 3] = png.transparency && sample === png.transparency[0] ? 0 : max2;
      } else if (png.channels <= 2) {
        out[d] = out[d + 1] = out[d + 2] = png.data[s];
        out[d + 3] = png.channels === 2 ? png.data[s + 1] : png.transparency && png.data[s] === png.transparency[0] ? 0 : max2;
      } else {
        out[d] = png.data[s];
        out[d + 1] = png.data[s + 1];
        out[d + 2] = png.data[s + 2];
        out[d + 3] = png.channels === 4 ? png.data[s + 3] : png.transparency && png.transparency.every((v: any, k: any) => png.data[s + k] === v) ? 0 : max2;
      }
    }
    return { width: png.width, height: png.height, bitDepth, data: out };
  }
  function encodeHeightmap(width: number, height: number, gray: Uint16Array): any {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || !(gray instanceof Uint16Array) || gray.length !== width * height) throw new Error("高程图片数据无效。");
    return encodePng({ width, height, depth: 16, channels: 1, data: gray }, { zlib: { level: 6 } });
  }
  return { encodeHeightmap, rgba };
})();
