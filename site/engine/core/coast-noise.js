"use strict";
globalThis.AtlasCoastNoise = (simplex3, worldSeed, fullWidth) => {
  const seed = (worldSeed | 0) + 4049;
  const a = simplex3(seed + 11);
  const b = simplex3(seed + 12);
  const c = simplex3(seed + 13);
  const radius = fullWidth / (2 * Math.PI);
  function octave(noise, cos, sin, y, frequency, offset) {
    const r = radius * frequency;
    return noise(cos * r + offset, sin * r - offset, y * frequency + offset * 0.37);
  }
  function fractal(noise, cos, sin, y, frequency, count, offset) {
    let result = 0;
    let sum = 0;
    let amplitude = 0.5;
    for (let k = 0; k < count; k++) {
      result += amplitude * octave(noise, cos, sin, y, frequency, offset + k * 19.1);
      sum += amplitude;
      amplitude *= 0.5;
      frequency *= 2.03;
    }
    return result / sum;
  }
  return (x, y) => {
    const angle = x / radius;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dx = 10 * fractal(a, cos, sin, y, 0.013, 2, 1.7);
    const dy = 10 * fractal(a, cos, sin, y, 0.013, 2, 41.3);
    const warped = (x + dx) / radius;
    const wc = Math.cos(warped);
    const ws = Math.sin(warped);
    const wy = y + dy;
    const crease = 1 - Math.abs(octave(c, wc, ws, wy, 0.03, 5.5));
    return 0.82 * (7.4 * fractal(b, wc, ws, wy, 0.013, 3, 3.1) + 3.6 * fractal(b, wc, ws, wy, 0.042, 2, 9.4) + 1 * fractal(c, wc, ws, wy, 0.13, 2, 2.2) + 0.28 * fractal(c, cos, sin, y, 0.36, 2, 7.9) + 3 * crease * crease * crease * crease - 0.6);
  };
};
