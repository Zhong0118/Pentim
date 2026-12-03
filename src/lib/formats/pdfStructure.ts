import type { StructTreeNode, TextContent } from 'pdfjs-dist/types/src/display/api';
import type { BodyStructure } from '../../types/pentim';

// PDF.js exposes semantic roles and text separately. Their marked-content IDs
// connect them without guessing headings from font size or changing body text.
export function pdfStructure(tree: StructTreeNode | null, items: TextContent['items']): BodyStructure {
  if (!tree) return {};
  type Block = { paragraph: number; level: number };
  const byId = new Map<string, Block>();
  let paragraph = 0;
  function visit(node: StructTreeNode, inherited?: Block) {
    const heading = /^H([1-6])?$/.exec(node.role);
    const block =
      heading || node.role === 'P'
        ? { paragraph: paragraph++, level: heading ? Number(heading[1] ?? 1) : 0 }
        : inherited;
    for (const child of node.children) {
      if ('children' in child) visit(child, block);
      else if (block && child.type === 'content') byId.set(child.id, block);
    }
  }
  visit(tree);
  const headings: Record<number, number> = {},
    paragraphs: Record<number, number> = {};
  const stack: (Block | undefined)[] = [];
  let line = 0;
  for (const item of items) {
    if ('str' in item) {
      const block = stack.at(-1);
      if (block && item.str.trim()) {
        paragraphs[line] = block.paragraph;
        if (block.level) headings[line] = block.level;
      }
      if (item.hasEOL) line++;
    } else if (item.type === 'endMarkedContent') stack.pop();
    else stack.push(byId.get(item.id) ?? stack.at(-1));
  }
  return {
    ...(Object.keys(headings).length && { headings }),
    ...(Object.keys(paragraphs).length && { paragraphs }),
  };
}
