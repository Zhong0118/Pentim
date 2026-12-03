import type { BodyStructure } from '../../types/pentim';
import mammoth from 'mammoth/mammoth.browser.min.js';

export async function readWordBody(file: File, structure: BodyStructure = {}): Promise<string[]> {
  try {
    // The raw-text API drops manual line breaks. Use paragraph markup to keep them.
    const input = { arrayBuffer: await file.arrayBuffer() };
    const result = await mammoth.convertToHtml(input, {
      styleMap: [
        ...Array.from({ length: 6 }, (_, i) => i + 1).flatMap((level) => [
          `p.Heading${level} => h${level}:fresh`,
          `p[style-name='Heading ${level}'] => h${level}:fresh`,
        ]),
        'p => p:fresh',
      ],
      includeDefaultStyleMap: false,
      includeEmbeddedStyleMap: false,
      ignoreEmptyParagraphs: false,
      convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
    });
    const template = document.createElement('template');
    template.innerHTML = result.value;
    const body = template.content;
    // Note and comment lists are outside the document body.
    const notes = body.querySelectorAll('ol, dl, a[id^="footnote-ref-"], a[id^="endnote-ref-"]');
    for (const note of notes) note.remove();
    for (const lineBreak of body.querySelectorAll('br')) lineBreak.replaceWith('\n');
    const lines: string[] = [];
    for (const [paragraphIndex, paragraph] of [...body.querySelectorAll('p,h1,h2,h3,h4,h5,h6')].entries()) {
      const level = Number(paragraph.tagName.slice(1));
      for (const line of (paragraph.textContent ?? '').split('\n')) {
        if (level) (structure.headings ??= {})[lines.length] = level;
        (structure.paragraphs ??= {})[lines.length] = paragraphIndex;
        lines.push(line);
      }
    }
    return lines;
  } catch {
    throw new Error(`无法读取「${file.name}」的 Word 正文，请确认文件可打开且未加密，或另存为 .docx 后重试`);
  }
}
