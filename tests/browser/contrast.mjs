// Runs in the browser so text and alpha-composited backgrounds come from the active theme.
export function measureContrast() {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const colors = new Map();
  function rgba(color) {
    if (!colors.has(color)) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      colors.set(
        color,
        [...ctx.getImageData(0, 0, 1, 1).data].map((v) => v / 255),
      );
    }
    return colors.get(color);
  }
  const blend = (over, under) => under.map((v, i) => over[i] * over[3] + v * (1 - over[3]));
  const lum = (rgb) =>
    rgb.reduce(
      (n, v, i) =>
        n + (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i],
      0,
    );
  let min = Infinity;
  const failures = [];
  const root = document.querySelector('[role=dialog]') ?? document.body;
  for (const el of root.querySelectorAll('*')) {
    if (
      !(el instanceof HTMLElement) ||
      !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
      el.closest('[disabled],[aria-disabled=true],[hidden]')
    )
      continue;
    const placeholder = el instanceof HTMLInputElement && !el.value && el.placeholder;
    if (!placeholder && ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const foreground = getComputedStyle(el, placeholder ? '::placeholder' : null);
    const ink = rgba(foreground.color).slice();
    ink[3] *= Number(foreground.opacity);
    const layers = [];
    for (let p = el; p; p = p.parentElement) layers.push(rgba(getComputedStyle(p).backgroundColor));
    const bg = layers.reverse().reduce((under, over) => blend(over, under), [1, 1, 1]);
    const [low, high] = [lum(bg), lum(blend(ink, bg))].sort((a, b) => a - b);
    const ratio = (high + 0.05) / (low + 0.05);
    min = Math.min(min, ratio);
    if (ratio < 4.5) failures.push([placeholder || el.textContent.trim().slice(0, 25), ratio]);
  }
  return { minimum: Number(min.toFixed(2)), failures };
}
