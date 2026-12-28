// Alpha cleanup and foreground colour estimation.
//
// Multiplying the photo by the mask is not enough: pixels on the edge are a mix of subject and background,
// so hair keeps a halo of the old backdrop. Here the mix is undone. For each channel, with alpha a:
//   image = a * F + (1 - a) * B
// F and B are estimated with blurred averages weighted by the mask, in two passes (wide, then narrow).
// Method: Forte, "Approximate Fast Foreground Colour Estimation", ICIP 2021.

const EPS = 1e-5;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Mean over a (2r + 1) square, in linear time. Near the borders it averages only what exists.
export function boxBlur(src, w, h, r, dst, tmp) {
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0, count = 0;
    for (let x = 0; x <= Math.min(r, w - 1); x++) { sum += src[row + x]; count++; }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / count;
      if (x + r + 1 < w) { sum += src[row + x + r + 1]; count++; }
      if (x - r >= 0) { sum -= src[row + x - r]; count--; }
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0, count = 0;
    for (let y = 0; y <= Math.min(r, h - 1); y++) { sum += tmp[y * w + x]; count++; }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / count;
      if (y + r + 1 < h) { sum += tmp[(y + r + 1) * w + x]; count++; }
      if (y - r >= 0) { sum -= tmp[(y - r) * w + x]; count--; }
    }
  }
}

// Models leave a faint veil over flat areas. Snap the extremes.
export function cleanAlpha(rgba, length) {
  const alpha = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const v = rgba[4 * i] / 255;
    alpha[i] = v < 0.012 ? 0 : v > 0.988 ? 1 : v;
  }
  return alpha;
}

// Returns RGBA pixels with the background removed from the colour, not only from the alpha.
export function cutOut(rgba, alpha, w, h) {
  const n = w * h, scale = Math.max(0.5, Math.max(w, h) / 1024);
  const wide = Math.max(2, Math.round(45 * scale)), narrow = Math.max(1, Math.round(3 * scale));
  const [tmp, inside, outside, channel, F, B, fg, wideAlpha, narrowAlpha] = Array.from({ length: 9 }, () => new Float32Array(n));
  const out = new Uint8ClampedArray(n * 4);
  boxBlur(alpha, w, h, wide, wideAlpha, tmp);
  boxBlur(alpha, w, h, narrow, narrowAlpha, tmp);

  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < n; i++) {
      channel[i] = rgba[4 * i + c] / 255;
      inside[i] = channel[i] * alpha[i];
      outside[i] = channel[i] * (1 - alpha[i]);
    }
    boxBlur(inside, w, h, wide, F, tmp);
    boxBlur(outside, w, h, wide, B, tmp);
    for (let i = 0; i < n; i++) {
      const a = alpha[i], f = F[i] / (wideAlpha[i] + EPS), b = B[i] / (1 - wideAlpha[i] + EPS);
      fg[i] = clamp01(f + a * (channel[i] - a * f - (1 - a) * b));
      inside[i] = fg[i] * a;
      outside[i] = b * (1 - a);
    }
    boxBlur(inside, w, h, narrow, F, tmp);
    boxBlur(outside, w, h, narrow, B, tmp);
    for (let i = 0; i < n; i++) {
      const a = alpha[i];
      if (a === 1) { out[4 * i + c] = rgba[4 * i + c]; continue; }
      const f = F[i] / (narrowAlpha[i] + EPS), b = B[i] / (1 - narrowAlpha[i] + EPS);
      out[4 * i + c] = Math.round(clamp01(f + a * (channel[i] - a * f - (1 - a) * b)) * 255);
    }
  }
  for (let i = 0; i < n; i++) out[4 * i + 3] = Math.round(alpha[i] * 255);
  return out;
}
