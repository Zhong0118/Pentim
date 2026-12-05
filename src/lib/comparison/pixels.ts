import type { ImageStats } from '../../types/pentim';

// Both originals share the top-left origin. Pixels outside a smaller image are transparent.
export function comparePixels(a: ImageData, b: ImageData, overlay?: ImageData): ImageStats {
  const width = Math.max(a.width, b.width), height = Math.max(a.height, b.height);
  const output = overlay?.data;
  let changedPixels = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = x < a.width && y < a.height ? (y * a.width + x) * 4 : -4;
      const j = x < b.width && y < b.height ? (y * b.width + x) * 4 : -4;
      const r = b.data[j] ?? 0, g = b.data[j+1] ?? 0, blue = b.data[j+2] ?? 0, alpha = b.data[j+3] ?? 0;
      const delta = Math.abs((a.data[i] ?? 0) - r) + Math.abs((a.data[i+1] ?? 0) - g)
        + Math.abs((a.data[i+2] ?? 0) - blue) + Math.abs((a.data[i+3] ?? 0) - alpha);
      const changed = delta > 24;
      if (changed) changedPixels++;
      if (output) {
        const k = (y * width + x) * 4;
        output[k] = changed ? 55 : r;
        output[k+1] = changed ? 107 : g;
        output[k+2] = changed ? 240 : blue;
        output[k+3] = changed ? 225 : Math.round(alpha * 0.28);
      }
    }
  }
  return { width, height, changedPixels, diffPercent: Number((100 * changedPixels / (width * height)).toFixed(2)) };
}

export function pixelPercent(stats: ImageStats) {
  return stats.changedPixels && stats.diffPercent === 0 ? '<0.01%' : stats.diffPercent + '%';
}
