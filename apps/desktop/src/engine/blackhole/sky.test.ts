import { expect, it, vi } from 'vitest';

const pixels = vi.hoisted(() => new Uint8Array(4));
vi.mock('./skyPixels.js', () => ({ SKY_WIDTH: 1024, SKY_HEIGHT: 512, spaceSkyPixels: () => pixels }));

it('starts with a dark sky and uploads the nebula once, when its pixels arrive', async () => {
  // @ts-expect-error internal engine module without types for configureSpaceSky
  const { configureSpaceSky, preloadSky } = await import('./sky.js');
  const texImage2D = vi.fn();
  const gl = new Proxy({ texImage2D }, { get: (t, k) => k === 'texImage2D' ? t.texImage2D : () => ({}) });
  const update = configureSpaceSky({}, gl, 0, { view: { zoom: 1, yaw: 0, pitch: 0, center: [0, 0, 0] } });
  update(0);
  expect(texImage2D).toHaveBeenCalledTimes(1);
  await preloadSky();
  update(0); update(0);
  expect(texImage2D).toHaveBeenCalledTimes(2);
  expect(texImage2D.mock.lastCall).toContain(pixels);
});
