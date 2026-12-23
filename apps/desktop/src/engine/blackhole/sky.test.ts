import { expect, it, vi } from 'vitest';

const spaceSkyPixels = vi.hoisted(() => vi.fn(() => new Uint8Array(4)));
vi.mock('./skyPixels.js', () => ({ SKY_WIDTH: 1, SKY_HEIGHT: 1, spaceSkyPixels }));

it('never computes the nebula on the main thread while warming up', async () => {
  // @ts-expect-error internal engine module without types for this function
  const { configureSpaceSky } = await import('./sky.js');
  const gl = (extra: object) => new Proxy(extra, { get: (t, k) => k in t ? t[k as keyof typeof t] : k === 'warmingUp' ? undefined : () => ({}) });
  const scene = { view: { zoom: 1, yaw: 0, pitch: 0, center: [0, 0, 0] } };
  configureSpaceSky({}, gl({ warmingUp: true }), 0, scene);
  expect(spaceSkyPixels).not.toHaveBeenCalled();
  configureSpaceSky({}, gl({}), 0, scene);
  expect(spaceSkyPixels).toHaveBeenCalledOnce();
});
