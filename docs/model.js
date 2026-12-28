// Loads the segmentation model and turns a picture into a mask.
// BEN2 needs WebGPU with half precision. Everything else gets a smaller BiRefNet on WebAssembly.
// It is the 512 px export because the 1024 px one needs more memory than a browser gives to WebAssembly.

import { cleanAlpha, cutOut } from './matting.js';

const LIBRARY = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const GPU = { id: 'onnx-community/BEN2-ONNX', device: 'webgpu', dtype: 'fp16', side: 1024 };
const CPU = { id: 'studioludens/birefnet-lite-512', device: 'wasm', dtype: 'fp32', side: 512 };

let ready = null;

async function supportsGpu() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    return Boolean(adapter?.features.has('shader-f16'));
  } catch { return false; }
}

async function open(config, onProgress) {
  const { AutoModel, AutoProcessor, RawImage } = await import(LIBRARY);
  const files = {};
  const progress_callback = (p) => {
    if (p.status !== 'progress' || !(p.total > 5e6)) return;   // the small json files would make the bar jump
    files[p.file] = p;
    const sum = (key) => Object.values(files).reduce((t, f) => t + f[key], 0);
    onProgress({ loaded: sum('loaded'), total: sum('total') });
  };
  const model = await AutoModel.from_pretrained(config.id, { device: config.device, dtype: config.dtype, progress_callback });
  return { model, processor: await AutoProcessor.from_pretrained(config.id), RawImage, side: config.side };
}

export function load(onProgress = () => {}) {
  ready ??= (async () => {
    if (await supportsGpu()) {
      try { return await open(GPU, onProgress); } catch (error) { console.warn('WebGPU failed, using the lighter model', error); }
    }
    return open(CPU, onProgress);
  })().catch((error) => { ready = null; throw error; });
  return ready;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const context = c.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  return context;
}

async function predict(bitmap) {
  const { model, processor, RawImage, side } = await load();
  const input = canvas(side, side);
  input.drawImage(bitmap, 0, 0, side, side);
  const rgba = input.getImageData(0, 0, side, side).data, rgb = new Uint8ClampedArray(side * side * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) { rgb[j] = rgba[i]; rgb[j + 1] = rgba[i + 1]; rgb[j + 2] = rgba[i + 2]; }
  const { pixel_values } = await processor(new RawImage(rgb, side, side, 3));
  const outputs = await model({ [model.sessions.model.inputNames[0]]: pixel_values });
  let mask = Object.values(outputs)[0].to('float32');
  if (mask.data.some((v) => v < -0.01 || v > 1.01)) mask = mask.sigmoid();   // some exports return logits
  return { mask: mask.data, side };
}

export async function removeBackground(blob) {
  const bitmap = await createImageBitmap(blob), { width: w, height: h } = bitmap;
  const { mask, side } = await predict(bitmap);

  const small = canvas(side, side), pixels = small.createImageData(side, side);
  for (let i = 0; i < side * side; i++) { pixels.data[4 * i] = mask[i] * 255; pixels.data[4 * i + 3] = 255; }
  small.putImageData(pixels, 0, 0);
  const full = canvas(w, h);
  full.drawImage(small.canvas, 0, 0, w, h);                    // the browser does the smooth upscale
  const alpha = cleanAlpha(full.getImageData(0, 0, w, h).data, w * h);

  const result = canvas(w, h);
  result.drawImage(bitmap, 0, 0);
  const source = result.getImageData(0, 0, w, h);
  result.putImageData(new ImageData(cutOut(source.data, alpha, w, h), w, h), 0, 0);
  return new Promise((resolve, reject) => result.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The image is too large for this browser.'))), 'image/png'));
}
