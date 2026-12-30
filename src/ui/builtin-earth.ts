/* 地球基准按资料格式版本读取，与世界推演版本独立。 */
type EarthLayerManifest = { version: number; width: number; height: number; projection: string; heightEncoding: string; shoreSubdivisions: number; layers: Record<string, string> };
interface BuiltinEarthScope {
  Config: {
    VERSION: string;
    defaults(): Record<string, unknown>;
    verCmp(a: string, b: string): number;
    isPersonalEarthSlot(state: object): boolean;
  };
  Military: { validateRules(): unknown };
  HumanRules: { VERSION: string; SPECIES_KINGDOMS: readonly string[] };
  WorldStore: { earthArchive(): Promise<unknown> };
  WorldAssets: { digest(bytes: Uint8Array): Promise<string> };
  WorldPackage: { decode(file: Blob, options: { decodeEarth: (manifest: EarthLayerManifest, files: Record<string, Uint8Array>) => Promise<unknown> }): Promise<{ earthReference?: unknown }> };
  BuiltinEarth: unknown;
}
(function (G: BuiltinEarthScope) {
  'use strict';
  const width = 2176, height = 1088;
  const name = '地球 · 现实地形对照';
  // 保持地球的固定链接，不把入口绑定到当前版本的问卷和资料库摘要。
  const key = 'w=1311303013111111100121&s=6371&r=2176&v=2&o=1&k=3&x=uradius%253AradiusKm%253D6371&h=20986ffc756afdaa';
  const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] % 1000000000;
  const state = (seed = 6371): Record<string, unknown> => ({ ...G.Config.defaults(), seed, res: width, earthReference: true,
    militaryRules: G.Military.validateRules() });
  const record = {
    key, name, builtin: true, state: state(), engineVersion: G.Config.VERSION, rulesVersion: G.HumanRules.VERSION,
    names: { world: name }, markers: [], people: [], created: 0, updated: 0, thumbV: 2,
    summary: '首次推演个人地球 · 实测板块、地形与河湖',
    thumb: new URL('data/earth/earth-thumb.png', document.baseURI).href
  };
  const matches = (value: unknown) => value === key;

  // 同一规则号也可能保存了现行物种库已不再支持的大类。只判定快照能否复用，不修改原档。
  function needsSurvey(saved: WorldStoreRecord): saved is WorldStoreRecord & { state: { seed: number } } {
    const input = saved.state;
    if (saved.engineVersion !== record.engineVersion || !saved.builtin || !matches(saved.key) ||
        !input || typeof input !== 'object' || !('seed' in input) || typeof input.seed !== 'number' ||
        !Number.isInteger(input.seed) || !G.Config.isPersonalEarthSlot(input) || 'modSnapshot' in input)
      return false;
    if (saved.rulesVersion === record.rulesVersion) {
      const lib = 'slibs' in input && input.slibs;
      if (!lib || typeof lib !== 'object' || !('libraries' in lib) || !Array.isArray(lib.libraries)) return false;
      return lib.libraries.some((s: unknown) => !!s && typeof s === 'object' &&
        (!('kingdom' in s) || typeof s.kingdom !== 'string' || !G.HumanRules.SPECIES_KINGDOMS.includes(s.kingdom)));
    }
    const version = (rules?: string) => /^anchors-(\d+\.\d+\.\d+)-/.exec(rules ?? '')?.[1];
    const before = version(saved.rulesVersion), current = version(record.rulesVersion);
    return !!before && !!current && G.Config.verCmp(before, current) < 0;
  }

  // 固定入口只复用底图、问卷和地理标记。人物与国家编号属于某次推演，不能投到另一版历史。
  function survey(saved: WorldStoreRecord): WorldStoreRecord {
    if (!needsSurvey(saved)) return saved;
    const input = saved.state;
    const settings = state(input.seed);
    for (const field of ['a', 'custom', 'magic', 'poi', 'militaryRules', 'climateCustom', 'tempBias', 'moisture', 'popMode', 'popLo', 'popHi']) {
      if (Object.hasOwn(input, field)) settings[field] = Reflect.get(input, field);
    }
    const world = typeof saved['name'] === 'string' && saved['name'] ? saved['name'] : name;
    return { ...record, name: world, names: { world }, state: settings, created: saved['created'],
      markers: saved['markers'], customLabels: saved['customLabels'], evidence: saved['evidence'],
      summary: '按原种子和地球设置重新推演 · 可在地球设置中导出原档' };
  }
  async function archive() {
    const saved = await G.WorldStore.earthArchive();
    if (saved instanceof Blob) return saved;
    const response = await fetch('data/earth/earth.planet.zip?build=180010');
    if (!response.ok) throw new Error('地球档案读取失败');
    return response.blob();
  }
  const text = (s: unknown) => typeof s === 'string' && s.length > 0 && s.length <= 120 && !/[<>&\u0000-\u001f]/.test(s);
  const location = (lon: number, lat: number) => Number.isFinite(lon) && Math.abs(lon) <= 180 && Number.isFinite(lat) && Math.abs(lat) <= 90;
  const range = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  function vector(coords: unknown, stride: number, n = stride) {
    return Array.isArray(coords) && coords.length >= n && coords.length % stride === 0 &&
      coords.every((v, i) => Number.isFinite(v) && (i % stride > 1 || Math.abs(v) <= (i % stride ? 90 : 180)));
  }
  async function decode(manifest: EarthLayerManifest, files: Record<string,Uint8Array>) {
    if (manifest.version !== 1 || manifest.width !== width || manifest.height !== height ||
        manifest.projection !== 'equirectangular' || manifest.heightEncoding !== 'float32le' ||
        ![32,64].includes(manifest.shoreSubdivisions) || Object.keys(files).length !== Object.keys(manifest.layers || {}).length + 1)
      throw new Error('地球档案的资料版本或网格不受支持');
    async function layer(id: string, size?: number, limit: number = 16 * 1024 * 1024) {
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
      layer('shoreline', 0, 48*1024*1024), manifest.layers['lakeShore'] ? layer('lakeShore') : undefined,
      manifest.layers['relief'] ? layer('relief', 4320*2160*2) : undefined
    ]);
    const stride = 4 + fine * fine / 8;
    for (const field of [shoreline, lakeShore]) {
      if (!field) continue;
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
    if (elev.some(v => !Number.isFinite(v) || v < -12000 || v > 10000) || lakes.some((v: number) => v > 1))
      throw new Error('地球高程或湖泊栅格含无效值');
    const plate = JSON.parse(decoder.decode(platesBytes));
    const geo = JSON.parse(decoder.decode(geographyBytes));
    if (plate.W !== 544 || plate.H !== 272 || !Array.isArray(plate.plates) || plate.plates.length !== 52 ||
        !plate.plates.every((p: {id:number;name:unknown;lon:number;lat:number;ve:number;vn:number;speed:number;continental:unknown}, i: number) => p.id === i && text(p.name) && location(p.lon, p.lat) &&
          [p.ve, p.vn, p.speed].every(Number.isFinite) && typeof p.continental === 'boolean') ||
        typeof plate.plate !== 'string' || plate.plate.length !== 197292 || !Array.isArray(plate.segments) ||
        plate.segments.length !== 3 || !plate.segments.every((a: unknown) => vector(a, 2, 4) && (a as unknown[]).length % 4 === 0) ||
        !vector(plate.marks, 6))
      throw new Error('地球板块资料无效');
    if (!Array.isArray(geo.terminalLakes) || geo.terminalLakes.length > lakes.length ||
        !geo.terminalLakes.every((i: number) => range(i, 0, lakes.length - 1) && lakes[i] === 1) || !Array.isArray(geo.rivers) || geo.rivers.length > 6000 || !geo.rivers.every(
        (r: {name:unknown;tier:number;line:unknown}) => (r.name === '' || text(r.name)) && range(r.tier, 0, 3) && vector(r.line, 2, 4)) ||
        !Array.isArray(geo.labels) || geo.labels.length > 20000 || !geo.labels.every((l: {name:unknown;lon:number;lat:number;level:number;type:string}) =>
          text(l.name) && location(l.lon, l.lat) && range(l.level, 0, 3) &&
          ['lake', 'continent', 'range', 'plateau', 'plain', 'basin', 'island', 'desert', 'valley', 'peninsula', 'hills', 'ridge'].includes(l.type)))
      throw new Error('地球河流或地名资料无效');
    plate.mask = Uint8Array.from(atob(plate.plate), ch => ch.charCodeAt(0));
    if (plate.mask.length !== plate.W * plate.H || plate.mask.some((id: number) => id >= plate.plates.length))
      throw new Error('地球板块索引无效');
    delete plate.plate;
    return { width, height, identity: Object.keys(manifest.layers).sort().map(id => manifest.layers[id]).join('.'), elev, outlineLakes: lakes, shoreSubdivisions: fine, shoreline, lakeShore, relief, sourceHash: manifest.layers['elevation'], plate, geo };
  }
  async function load() {
    const result = await G.WorldPackage.decode(await archive(), { decodeEarth: decode });
    if (!result.earthReference) throw new Error('文件不是地球基准档案');
    return result.earthReference;
  }
  G.BuiltinEarth = { record, matches, state, newSeed, needsSurvey, survey, archive, load, decode };
})(window as typeof window & BuiltinEarthScope);
