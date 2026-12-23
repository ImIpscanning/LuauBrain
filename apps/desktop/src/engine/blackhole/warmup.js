// LuauBrain: compiles the engine's shaders in the background before the engine is created.
// The renderers check each shader synchronously, which froze the whole window for up to 2 s when the driver's shader
// cache was empty (first run, every update). Here the same factories run on a scratch context whose status queries are
// deferred; once the driver finishes, the real build gets the programs from the browser's program cache.
import { createLensRenderer } from './lensing.js';
import { createSkyRenderer, preloadSky } from './sky.js';

const scene = {view: {zoom: 1, yaw: 0, pitch: 0, center: [0, 0, 0]}, time: 0, region: null, renderScale: 1};

function deferredSurface(attributes) {
  const gl = document.createElement('canvas').getContext('webgl2', attributes);
  const parallel = gl?.getExtension('KHR_parallel_shader_compile');
  if (!gl || !parallel) return null;
  const programs = [], status = gl.getProgramParameter.bind(gl), link = gl.linkProgram.bind(gl);
  gl.linkProgram = program => { programs.push(program); link(program); };
  gl.getShaderParameter = gl.getProgramParameter = () => true;
  gl.getUniformLocation = () => null;
  gl.warmingUp = true;
  return {
    surface: {getContext: () => gl, width: 1, height: 1},
    done: () => gl.isContextLost() || programs.every(program => status(program, parallel.COMPLETION_STATUS_KHR)),
    release: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

/** Resolves when creating the engine will no longer block. `groups` is part of the lens shader. Never rejects. */
export async function warmUp(quality, groups) {
  const sky = preloadSky();
  const jobs = [];
  try {
    const lens = deferredSurface({alpha: true, antialias: false, depth: false});
    if (lens) {
      jobs.push(lens);
      createLensRenderer(Array.from({length: groups}, () => ({particles: [], center: [0, 0, 0], spread: [1, 1, 1]})), scene, lens.surface);
    }
    if (quality === 'high') {
      const back = deferredSurface({alpha: false, antialias: false});
      if (back) { jobs.push(back); createSkyRenderer(back.surface, scene); }
    }
    const limit = performance.now() + 8000;
    while (!jobs.every(job => job.done()) && performance.now() < limit) await new Promise(resolve => setTimeout(resolve, 16));
  } catch (error) {
    console.warn('Shader warm-up skipped', error);
  }
  jobs.forEach(job => job.release());
  await sky;
}
