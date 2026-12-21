import { initialQuality, isSoftwareRenderer, type Quality } from './quality';

/** What this browser can draw: the starting quality, or null when it has no WebGL 2 and the map cannot run. */
export function probeDevice(): Quality | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  // Browsers allow few live contexts: give this one back at once.
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const nav = navigator as Navigator & { deviceMemory?: number };
  return initialQuality({ cores: nav.hardwareConcurrency, memory: nav.deviceMemory, software: isSoftwareRenderer(renderer) });
}
