import { Presentation } from 'pptx-ts/read';
import type { SlideBody } from '../../types/pentim';

export async function readSlides(file: File): Promise<SlideBody[]> {
  let pages: SlideBody[];
  try {
    const deck = await Presentation.load(await file.arrayBuffer());
    if (deck.presentationPart.dom.documentElement?.localName !== 'presentation') {
      throw new Error('Invalid presentation part');
    }
    pages = deck.slides.map(slide => {
      const root = slide.element_;
      if (root.localName !== 'sld') throw new Error('Invalid slide part');
      const ids = root.getElementsByTagNameNS('http://schemas.microsoft.com/office/powerpoint/2010/main', 'creationId');
      const creationId = Array.from(ids)
        .find(el => el.parentNode?.parentNode?.parentNode === root)?.getAttribute('val') || undefined;
      const text = slide.text;
      return { id: slide.slideId, creationId, lines: text ? text.split(/\r\n?|\n/) : [] };
    });
  } catch {
    throw new Error(`无法读取「${file.name}」的幻灯片，请确认文件可打开且未加密，或另存为 .pptx 后重试`);
  }
  if (!pages.length) throw new Error(`「${file.name}」没有可比较的幻灯片`);
  return pages;
}
