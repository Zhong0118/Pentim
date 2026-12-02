// A printed label can have a rectangular frame. Locate its four rules so they
// neither connect all the glyphs during screening nor reach the OCR worker.
function insideRules(counts: Uint16Array, across: number): [number, number] {
  const n = counts.length, edge = Math.ceil(n * 0.2);
  let from = 0, to = n;
  for (let i = 0; i < edge; i++) {
    if (counts[i] > across * 0.7) from = i + 1;
    if (counts[n - 1 - i] > across * 0.7) to = n - 1 - i;
  }
  return [from, to];
}

// Look for several separate glyphs in the same band of rows. Work at the
// painted size, so the source bitmap's DPI cannot turn a logo into a text block.
export function smallTextRegion({ width, height, data }: ImageData, inline = false) {
  if (width < 5 || height < 3) return;
  const gray = new Uint8Array(width * height);
  let light = 0, dark = 255, total = 0, colored = 0;
  for (let i = 0; i < gray.length; i++) {
    const p = 4 * i;
    const value = Math.round((data[p] * 3 + data[p + 1] * 6 + data[p + 2]) / 10);
    gray[i] = value;
    if (Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]) > 40) colored++;
    light = Math.max(light, value);
    dark = Math.min(dark, value);
    total += value;
  }
  if (light - dark < 20) return;
  const threshold = (light + dark) / 2;
  const darkInk = total / gray.length >= threshold;
  // Filled badges often contain perfectly legible text. Outside a text line,
  // their colored field or reverse type is stronger evidence of a graphic.
  if (colored > gray.length * 0.18 || (!darkInk && (!inline || width < height * 3))) return;
  const isolated = darkInk && total / gray.length > 210 && width < height * 1.6;
  const across = new Uint16Array(width), down = new Uint16Array(height);
  // Ignore the bright page surrounding a reversed label or a dark icon.
  for (let y = 0; y < height; y++) {
    const offset = y * width;
    let start = 0, end = width;
    if (!darkInk) {
      while (start < end && gray[offset + start] >= threshold) start++;
      while (end > start && gray[offset + end - 1] >= threshold) end--;
    }
    for (let x = 0; x < width; x++) {
      const i = offset + x;
      const foreground = x >= start && x < end && (gray[i] < threshold) === darkInk;
      gray[i] = Number(foreground);
      if (foreground) { across[x]++; down[y]++; }
    }
  }
  let [left, right] = insideRules(across, height);
  let [top, bottom] = insideRules(down, width);
  if (!left || !top || right === width || bottom === height) {
    left = top = 0;
    right = width;
    bottom = height;
  }
  const columns = new Uint16Array(width);
  let rows = 0;
  for (let y = top; y <= bottom; y++) {
    let rowInk = 0;
    if (y < bottom) {
      for (let x = left; x < right; x++) {
        if (gray[y * width + x]) {
          columns[x]++;
          rowInk++;
        }
      }
    }
    if (rowInk) {
      rows++;
    } else if (rows) {
      let groups = 0, first = 0, last = 0, ink = 0;
      for (let x = left; x <= right; x++) {
        if (x < right && columns[x]) {
          if (!groups) first = x;
          if (!columns[x - 1]) groups++;
          ink += columns[x];
          last = x;
        } else if (groups && (x === right || x - last > rows)) {
          // Distant repeated badges share a PDF drawing operation, not a word.
          const span = last - first + 1;
          if (rows >= 3 && groups >= 2 && span >= rows && ink < rows * span * 0.75) {
            return { left, top, right, bottom };
          }
          if ((inline || isolated) && groups === 1 && rows >= 4 && span <= rows * 1.35 && ink < rows * span * 0.88) {
            return { left, top, right, bottom, single: inline ? 'inline' as const : 'isolated' as const };
          }
          groups = ink = 0;
        }
      }
      columns.fill(0);
      rows = 0;
    }
  }
}
