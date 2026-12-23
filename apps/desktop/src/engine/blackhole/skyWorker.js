import { spaceSkyPixels } from './skyPixels.js';
const pixels = spaceSkyPixels();
postMessage(pixels, [pixels.buffer]);
