  // 星球推演 · 城市生成器源码/src/rng.js
interface RngFunction {
    (): number;
    int(n: number): number;
    range(a: number, b: number): number;
    pick(a: any[]): any;
    chance(p: number): boolean;
}

  function hash32(...parts: Array<string | number>): number {
    let h = 2166136261 >>> 0;
    for (const p of parts) {
      const s = typeof p === "number" ? Number.isInteger(p) ? String(p) : p.toFixed(4) : p;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      h ^= 255;
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= h >>> 16;
    h = Math.imul(h, 2146121005) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 2221713035) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  }
  function rng(seed: number): RngFunction {
    let s = seed >>> 0;
    const f = (() => {
      s = s + 1831565813 >>> 0;
      let t = s;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }) as unknown as RngFunction;
    f.int = (n) => Math.floor(f() * n);
    f.range = (a, b) => a + (b - a) * f();
    f.pick = (a) => a[Math.floor(f() * a.length)];
    f.chance = (p) => f() < p;
    return f;
  }
  function noise2(seed: number): (x: number, y: number) => number {
    const perm = new Uint8Array(512), r = rng(seed);
    for (let i = 0; i < 256; i++) perm[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = r.int(i + 1);
      const t = perm[i];
      perm[i] = perm[j];
      perm[j] = t;
    }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
    const g = new Float32Array(256);
    for (let i = 0; i < 256; i++) g[i] = r() * 2 - 1;
    const fade = (t: number) => t * t * (3 - 2 * t);
    return (x: number, y: number) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
      const a = g[perm[perm[X] + Y]], b = g[perm[perm[X + 1] + Y]], c = g[perm[perm[X] + Y + 1]], d = g[perm[perm[X + 1] + Y + 1]];
      const u = fade(fx), v = fade(fy);
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    };
  }
  function fbm(n: (x: number, y: number) => number, x: number, y: number, oct: number = 3): number {
    let s = 0, a = 1, f = 1, t = 0;
    for (let i = 0; i < oct; i++) {
      s += n(x * f + i * 17.3, y * f - i * 9.1) * a;
      t += a;
      a *= 0.5;
      f *= 2.03;
    }
    return s / t;
  }
