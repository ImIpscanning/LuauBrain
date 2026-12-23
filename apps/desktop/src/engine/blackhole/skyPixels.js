// From second-brain-black-hole 0.1.3, Copyright (c) 2026 williamwasen, MIT License (see ./LICENSE).
// LuauBrain: split out of sky.js so a worker can compute it (about 350 ms of CPU) without freezing the interface.
// One deterministic celestial sphere, shared by unobstructed sky and bent rays.
export const SKY_WIDTH = 1024, SKY_HEIGHT = 512;
export function spaceSkyPixels() {
  const width = SKY_WIDTH, height = SKY_HEIGHT;
  const data = new Uint8ClampedArray(width * height * 4);
  const hash = (x, y, z) => {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = x => x * x * (3 - 2 * x);
  const mix = (a, b, t) => a + (b - a) * t;
  function noise(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);
    return mix(mix(mix(hash(ix, iy, iz), hash(ix + 1, iy, iz), fx),
      mix(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), fx), fy),
      mix(mix(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), fx),
      mix(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), fx), fy), fz);
  }
  function field(x, y, z) {
    return noise(x * 2.2 + 11, y * 2.2, z * 2.2) * .45
      + noise(x * 5.3, y * 5.3 + 23, z * 5.3) * .27
      + noise(x * 13.1, y * 13.1, z * 13.1 + 7) * .17
      + noise(x * 31.7 + 41, y * 31.7, z * 31.7) * .08
      + noise(x * 75.3, y * 75.3 + 19, z * 75.3) * .03;
  }
  for (let row = 0; row < height; row++) {
    const lat = ((row + .5) / height - .5) * Math.PI;
    const cy = Math.cos(lat), y = Math.sin(lat);
    for (let col = 0; col < width; col++) {
      const lon = ((col + .5) / width - .5) * 2 * Math.PI;
      const x = Math.sin(lon) * cy, z = -Math.cos(lon) * cy;
      const n = field(x, y, z);
      const warp = (noise(x * 3 + 8, y * 3 - 2, z * 3) - .5) * .20;
      const latitude = x * .706 + y * .706 + z * .055 + warp;
      const band = Math.exp(-latitude * latitude / .035);
      const core = Math.pow(Math.max(0, -.32 * x + .14 * y - .937 * z), 7);
      const dust = .06 + .94 * smooth(Math.min(1, Math.max(0, (n - .36) * 4.6)));
      const cloud = band * (10 + 32 * core) * dust * (.30 + n);
      const blue = Math.pow(Math.max(0, .78 * x - .25 * y + .573 * z), 3);
      const rust = core * noise(x * 4 + 71, y * 4, z * 4);
      const at = (row * width + col) * 4;
      data[at] = 1.0 + cloud * (.86 + rust * .70) + blue * band * 2;
      data[at + 1] = 1.8 + cloud * (.73 - rust * .15) + blue * band * 5;
      data[at + 2] = 4.0 + cloud * (1.48 - rust * .38) + blue * band * 12;
      data[at + 3] = 255;
    }
  }
  return new Uint8Array(data.buffer);
}
