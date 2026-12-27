// Estimates how far away everything is (Depth Anything V2 Small, Apache-2.0, on ONNX Runtime, MIT). Runs off the main thread.
import * as ort from '../vendor/ort/ort.js';
let session = null, name = '';
const M = [.485, .456, .406], S = [.229, .224, .225];
self.onmessage = async ({ data: m }) => {
  try {
    if (m.t === 'load') { ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.logLevel = 'error'; ort.env.wasm.wasmBinary = m.wasm; ort.env.wasm.wasmPaths = { mjs: new URL('../vendor/ort/ort-wasm.js', import.meta.url).href, wasm: new URL('../vendor/ort/ort.wasm', import.meta.url).href };
      session = await ort.InferenceSession.create(new Uint8Array(m.model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableMemPattern: false }); name = session.outputNames[0]; postMessage({ t: 'ready' }); return; }
    if (m.t === 'run') { const { w, h } = m, p = new Uint8Array(m.px), n = w * h, x = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[k * n + i] = (p[i * 4 + k] / 255 - M[k]) / S[k];
      const t = performance.now(), r = await session.run({ pixel_values: new ort.Tensor('float32', x, [1, 3, h, w]) }), d = new Float32Array(r[name].data); postMessage({ t: 'depth', id: m.id, d, w, h, ms: performance.now() - t, px: m.px }, [d.buffer, m.px]); }
  } catch (e) { postMessage({ t: 'err', id: m.id, e: String(e?.message || e) }); }
};
