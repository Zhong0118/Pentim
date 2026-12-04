import { slideContent } from '../comparison/slideContent.ts';
import { Presentation } from 'pptx-ts/read';
import type { SlideBody } from '../../types/pentim';

export async function readSlides(file: File): Promise<SlideBody[]> {
  let pages: SlideBody[];
  try {
    const deck = await Presentation.load(await file.arrayBuffer());
    if (deck.presentationPart.dom.documentElement?.localName !== 'presentation') {
      throw new Error('Invalid presentation part');
    }
    const media = new Map<string, Promise<string>>();
    pages = await Promise.all(deck.slides.map(async slide => {
      const root = slide.element_;
      if (root.localName !== 'sld') throw new Error('Invalid slide part');
      const ids = root.getElementsByTagNameNS('http://schemas.microsoft.com/office/powerpoint/2010/main', 'creationId');
      const creationId = Array.from(ids)
        .find(el => el.parentNode?.parentNode?.parentNode === root)?.getAttribute('val') || undefined;
      const text = slide.text;
      const pictures = globalThis.crypto?.subtle
        ? Array.from(root.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/main', 'blip')) : [];
      const images: Promise<string>[] = [];
      for (const picture of pictures) {
        const ref = picture.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
        if (!ref || !slide.relationships.get(ref)) continue;
        const path = slide.relationships.resolveTarget(ref);
        const part = deck.opc.part(path);
        if (!part) continue;
        let digest = media.get(path);
        if (!digest) {
          digest = crypto.subtle.digest('SHA-256', Uint8Array.from(part.serialize())).then(hash =>
            Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join(''));
          media.set(path, digest);
        }
        images.push(digest);
      }
      const imageKey = images.length ? (await Promise.all(images)).join('.') : undefined;
      return { id: slide.slideId, creationId, imageKey, lines: text ? text.split(/\r\n?|\n/) : [] };
    }));
  } catch {
    throw new Error(`无法读取「${file.name}」的幻灯片，请确认文件可打开且未加密，或另存为 .pptx 后重试`);
  }
  if (!pages.length) throw new Error(`「${file.name}」没有可比较的幻灯片`);
  const content = slideContent(pages);
  return pages.map((page, i) => ({ ...page, bodyTitle: content[i].title }));
}
