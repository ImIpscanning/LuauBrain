import { expect, it } from 'vitest';
import html from '../index.html?raw';

// An inline style tag makes Tauri add a nonce to the CSP, and the Monaco editor loses its colours.
it('index.html has no inline style tag', () => {
  expect(html.replace(/<!--[\s\S]*?-->/g, '')).not.toMatch(/<style/i);
});
