/* 地球基准按资料格式版本读取，与世界推演版本独立。 */
(function (G: any) {
  'use strict';
  const width = 2176, height = 1088;
  const name = '地球 · 现实地形对照';
  // 保持地球的固定链接，不把入口绑定到当前版本的问卷和资料库摘要。
  const key = 'w=1311303013111111100121&s=6371&r=2176&v=2&o=1&k=3&x=uradius%253AradiusKm%253D6371&h=20986ffc756afdaa';
  const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] % 1000000000;
  const state = (seed = 6371) => ({ ...G.Config.defaults(), seed, res: width, earthReference: true,
    militaryRules: G.Military.validateRules() });
  const record = {
    key, name, builtin: true, state: state(), engineVersion: G.Config.VERSION, rulesVersion: G.HumanRules.VERSION,
    names: { world: name }, markers: [], people: [], created: 0, updated: 0, thumbV: 2,
    summary: '首次推演个人地球 · 实测板块、地形与河湖',
    thumb: new URL('data/earth/earth-thumb.png', document.baseURI).href
  };
  const matches = (value: unknown) => value === key;
  async function archive(bundled = false) {
    const saved = !bundled && await G.WorldStore.earthArchive();
    if (saved) return saved;
    const response = await fetch('data/earth/earth.planet.zip?build=1703r1');
    if (!response.ok) throw new Error('地球档案读取失败');
    return response.blob();
  }
  const text = (s: any) => typeof s === 'string' && s.length > 0 && s.length <= 120 && !/[<>&\u0000-\u001f]/.test(s);
  const location = (lon: number, lat: number) => Number.isFinite(lon) && Math.abs(lon) <= 180 && Number.isFinite(lat) && Math.abs(lat) <= 90;
  const range = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  function vector(coords: any, stride: any, n = stride) {
    return Array.isArray(coords) && coords.length >= n && coords.length % stride === 0 &&
      coords.every((v, i) => Number.isFinite(v) && (i % stride > 1 || Math.abs(v) <= (i % stride ? 90 : 180)));
  }
  async function decode(manifest: any, files: any) {
    if (manifest.version !== 1 || manifest.width !== width || manifest.height !== height ||
        manifest.projection !== 'equirectangular' || manifest.heightEncoding !== 'float32le' ||
        ![32,64].includes(manifest.shoreSubdivisions) || Object.keys(files).length !== Object.keys(manifest.layers || {}).length + 1)
      throw new Error('地球档案的资料版本或网格不受支持');
    async function layer(id: any, size?: any, limit: any = 16 * 1024 * 1024) {
      const hash = manifest.layers?.[id];
      if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash))
        throw new Error('地球档案缺少图层清单');
      const bytes = files['assets/' + hash + '.bin'];
      if (!bytes || (size ? bytes.byteLength !== size : bytes.byteLength > limit) ||
          await G.WorldAssets.digest(bytes) !== hash)
        throw new Error('地球档案的' + id + '图层校验失败');
      return bytes;
    }
    const fine = manifest.shoreSubdivisions;
    const [z, lakes, platesBytes, geographyBytes, shoreline, lakeShore, reliefBytes] = await Promise.all([
      layer('elevation', width * height * 4), layer('lakes', width * height), layer('plates'), layer('geography'),
      layer('shoreline', 0, 48*1024*1024), manifest.layers.lakeShore && layer('lakeShore'),
      manifest.layers.relief && layer('relief', 4320*2160*2)
    ]);
    const stride = 4 + fine * fine / 8;
    for (const field of [shoreline, lakeShore].filter(Boolean)) {
      if (!field.length || field.length % stride) throw new Error('地球水岸细分资料无效');
      const blocks = new DataView(field.buffer, field.byteOffset, field.byteLength);
      let prev = -1;
      for (let p=0; p<blocks.byteLength; p+=stride) {
        const i=blocks.getUint32(p,true);
        if (i<=prev || i>=width*height) throw new Error('地球水岸格网索引无效');
        prev=i;
      }
    }
    const relief = reliefBytes && new Int16Array(reliefBytes.slice().buffer);
    // 创建独立数组，避免因 ZIP 解码后的起始偏移而构造失败。
    const elev = new Float32Array(z.slice().buffer), decoder = new TextDecoder();
    if (elev.some(v => !Number.isFinite(v) || v < -12000 || v > 10000) || lakes.some((v: any) => v > 1))
      throw new Error('地球高程或湖泊栅格含无效值');
    const plate = JSON.parse(decoder.decode(platesBytes));
    const geo = JSON.parse(decoder.decode(geographyBytes));
    if (plate.W !== 544 || plate.H !== 272 || !Array.isArray(plate.plates) || plate.plates.length !== 52 ||
        !plate.plates.every((p: any, i: any) => p.id === i && text(p.name) && location(p.lon, p.lat) &&
          [p.ve, p.vn, p.speed].every(Number.isFinite) && typeof p.continental === 'boolean') ||
        typeof plate.plate !== 'string' || plate.plate.length !== 197292 || !Array.isArray(plate.segments) ||
        plate.segments.length !== 3 || !plate.segments.every((a: any) => vector(a, 2, 4) && a.length % 4 === 0) ||
        !vector(plate.marks, 6))
      throw new Error('地球板块资料无效');
    if (!Array.isArray(geo.terminalLakes) || geo.terminalLakes.length > lakes.length ||
        !geo.terminalLakes.every((i: any) => range(i, 0, lakes.length - 1) && lakes[i] === 1) || !Array.isArray(geo.rivers) || geo.rivers.length > 6000 || !geo.rivers.every(
        (r: any) => (r.name === '' || text(r.name)) && range(r.tier, 0, 3) && vector(r.line, 2, 4)) ||
        !Array.isArray(geo.labels) || geo.labels.length > 20000 || !geo.labels.every((l: any) =>
          text(l.name) && location(l.lon, l.lat) && range(l.level, 0, 3) &&
          ['lake', 'continent', 'range', 'plateau', 'plain', 'basin', 'island', 'desert', 'valley', 'peninsula', 'hills', 'ridge'].includes(l.type)))
      throw new Error('地球河流或地名资料无效');
    plate.mask = Uint8Array.from(atob(plate.plate), ch => ch.charCodeAt(0));
    if (plate.mask.length !== plate.W * plate.H || plate.mask.some((id: any) => id >= plate.plates.length))
      throw new Error('地球板块索引无效');
    delete plate.plate;
    return { width, height, identity: Object.keys(manifest.layers).sort().map(id => manifest.layers[id]).join('.'), elev, outlineLakes: lakes, shoreSubdivisions: fine, shoreline, lakeShore, relief, sourceHash: manifest.layers.elevation, plate, geo };
  }
  async function load(bundled = false) {
    const result = await G.WorldPackage.decode(await archive(bundled), { decodeEarth: decode });
    if (!result.earthReference) throw new Error('文件不是地球基准档案');
    return result.earthReference;
  }
  G.BuiltinEarth = { record, matches, state, newSeed, archive, load, decode };
})(window);
