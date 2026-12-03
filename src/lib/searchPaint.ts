import type { SearchHit } from './search';

export function paintMatches(root: HTMLElement, hits: SearchHit[], current?: SearchHit) {
  const groups = new Map<string, SearchHit[]>();
  for (const hit of hits) {
    const group = groups.get(hit.id);
    if (group) group.push(hit);
    else groups.set(hit.id, [hit]);
  }
  const all: Range[] = [];
  let active: Range | undefined;
  root.querySelectorAll<HTMLElement>('[data-find]').forEach((el, i) => {
    const group = groups.get(el.dataset.find || 'visible-' + i);
    if (!group) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes: { node: Node; end: number }[] = [];
    let length = 0;
    while (walker.nextNode()) {
      length += walker.currentNode.textContent?.length ?? 0;
      nodes.push({ node: walker.currentNode, end: length });
    }
    let startNode = 0;
    for (const hit of group) {
      while (nodes[startNode]?.end <= hit.start) startNode++;
      let last = startNode;
      while (nodes[last]?.end < hit.end) last++;
      if (!nodes[last]) continue;
      const range = new Range();
      range.setStart(nodes[startNode].node, hit.start - (nodes[startNode - 1]?.end ?? 0));
      range.setEnd(nodes[last].node, hit.end - (nodes[last - 1]?.end ?? 0));
      all.push(range);
      if (hit === current) {
        active = range;
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
  });
  if (active) {
    const rect = active.getClientRects()[0];
    const body = root.getBoundingClientRect();
    const findBar = root.parentElement?.querySelector('.diff-find')?.getBoundingClientRect();
    const top = findBar && rect && rect.right >= findBar.left ? findBar.bottom + 4 : body.top;
    const parent = active.startContainer.parentElement;
    let scroller = parent;
    while (scroller && scroller !== root && scroller.scrollHeight <= scroller.clientHeight)
      scroller = scroller.parentElement;
    if (scroller && rect) {
      if (rect.top < top) scroller.scrollTop += rect.top - top;
      else if (rect.bottom > body.bottom) scroller.scrollTop += rect.bottom - body.bottom;
    }
  }
  if (typeof Highlight !== 'undefined' && CSS.highlights) {
    const highlights = new Highlight();
    for (const range of all) highlights.add(range);
    CSS.highlights.set('pentim-find', highlights);
    if (active) CSS.highlights.set('pentim-current', new Highlight(active));
    return () => {
      CSS.highlights.delete('pentim-find');
      CSS.highlights.delete('pentim-current');
    };
  }
  // Older WebKit builds can draw ranges without wrapping React-owned text nodes.
  const layer = document.createElement('div');
  layer.className = 'find-mark-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  function draw() {
    const fragment = document.createDocumentFragment();
    for (const range of all) {
      const parent = range.startContainer.parentElement;
      const viewport = parent?.closest('[data-pane],.redline-scroll,.sheet-grid-scroll,.overflow-auto') ?? root;
      const bounds = viewport.getBoundingClientRect();
      for (const rect of range.getClientRects()) {
        const left = Math.max(rect.left, bounds.left),
          right = Math.min(rect.right, bounds.right);
        const top = Math.max(rect.top, bounds.top),
          bottom = Math.min(rect.bottom, bounds.bottom);
        if (right <= left || bottom <= top) continue;
        const mark = document.createElement('i');
        mark.dataset.current = String(range === active);
        Object.assign(mark.style, {
          left: left + 'px',
          top: top + 'px',
          width: right - left + 'px',
          height: bottom - top + 'px',
        });
        fragment.append(mark);
      }
    }
    layer.replaceChildren(fragment);
  }
  draw();
  root.addEventListener('scroll', draw, true);
  window.addEventListener('resize', draw);
  return () => {
    root.removeEventListener('scroll', draw, true);
    window.removeEventListener('resize', draw);
    layer.remove();
  };
}
