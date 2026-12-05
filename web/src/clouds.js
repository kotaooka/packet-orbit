const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const luma = (d, i) => (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255;

export function cloudAlpha(tc, day) {
  const n = tc.length / 4;
  const out = new Uint8ClampedArray(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const hi = Math.max(tc[i], tc[i + 1], tc[i + 2]) / 255;
    if (hi < 0.2) continue;
    const lo = Math.min(tc[i], tc[i + 1], tc[i + 2]) / 255;
    const lt = luma(tc, i);
    const k = smooth(0.45, 0.88, lt) * (1 - smooth(0.15, 0.35, (hi - lo) / hi)) * smooth(0.08, 0.35, lt - luma(day, i));
    out[p] = Math.round(k * 255);
  }
  return out;
}
