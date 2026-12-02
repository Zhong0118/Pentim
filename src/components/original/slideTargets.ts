import type { LineBox } from './LineTargets';

// Measure a text-only SVG. Geometry and font attributes are sufficient for hit
// testing; the full document continues to render as an inert image.
export function slideTargets(svg: string): LineBox[] {
  const source = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const ns = 'http://www.w3.org/2000/svg';
  const probe = document.createElementNS(ns, 'svg');
  const view = source.getAttribute('viewBox');
  if (!view) return [];
  const [, , width, height] = view
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (!(width > 0 && height > 0)) return [];
  probe.setAttribute('viewBox', view);
  Object.assign(probe.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    visibility: 'hidden',
    width: width + 'px',
    height: height + 'px',
  });
  const attrs = [
    'transform',
    'x',
    'y',
    'dx',
    'dy',
    'rotate',
    'font-size',
    'font-family',
    'font-weight',
    'font-style',
    'text-anchor',
    'textLength',
    'dominant-baseline',
    'letter-spacing',
  ];
  function copy(el: Element, parent: Element) {
    if (el.localName === 'text' && !el.hasAttribute('data-pentim-line')) return;
    if (!['g', 'text', 'tspan', 'svg'].includes(el.localName)) return;
    const item = document.createElementNS(ns, el.localName);
    for (const name of attrs) if (el.hasAttribute(name)) item.setAttribute(name, el.getAttribute(name)!);
    if (el.hasAttribute('data-pentim-line'))
      item.setAttribute('data-pentim-line', el.getAttribute('data-pentim-line')!);
    for (const node of el.childNodes) {
      if (node.nodeType === 1) copy(node as Element, item);
      else if (node.nodeType === 3 && el.localName !== 'g')
        item.append(document.createTextNode(node.textContent ?? ''));
    }
    if (item.childNodes.length) parent.append(item);
  }
  for (const child of source.children) copy(child, probe);
  document.body.append(probe);
  try {
    const rect = probe.getBoundingClientRect();
    return Array.from(probe.querySelectorAll('[data-pentim-line]'), (el) => {
      const box = el.getBoundingClientRect();
      return {
        line: Number(el.getAttribute('data-pentim-line')),
        left: (box.left - rect.left) / rect.width,
        right: (box.right - rect.left) / rect.width,
        top: (box.top - rect.top) / rect.height,
        bottom: (box.bottom - rect.top) / rect.height,
      };
    });
  } finally {
    probe.remove();
  }
}
