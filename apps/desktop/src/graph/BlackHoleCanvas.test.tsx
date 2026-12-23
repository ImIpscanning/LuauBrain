import { render, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { BlackHoleCanvas } from './BlackHoleCanvas';

vi.mock('../engine/blackhole/sky.js', () => ({ preloadSky: () => Promise.resolve() }));
vi.mock('../engine/blackhole/warmup.js', () => ({ warmUp: () => Promise.resolve() }));
vi.mock('../engine/blackhole/blackhole.js', () => ({
  createBlackHole: (el: HTMLElement) => {
    el.classList.add('sbbh');
    return { destroy() {}, update() {}, resize() {}, setMotion() {}, setOverlayOpen() {}, select() {} };
  },
}));

it('keeps the class the engine puts on its host after the reveal', async () => {
  const { container } = render(<BlackHoleCanvas graph={{ nodes: [], edges: [], regions: {} }} quality="high" maxFps={60} motion reducedMotion={false} label="mapa" />);
  await waitFor(() => expect(container.querySelector('.bh-reveal.ready')).not.toBeNull());
  // Without it the canvases lose their fixed size and grow every frame.
  expect(container.querySelector('.bh-canvas')?.classList.contains('sbbh')).toBe(true);
});
