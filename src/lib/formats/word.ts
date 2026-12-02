import mammoth from 'mammoth/mammoth.browser.min.js';

export async function readWordBody(file: File): Promise<string[]> {
  try {
    // The raw-text API drops manual line breaks. Use paragraph markup to keep them.
    const input = { arrayBuffer: await file.arrayBuffer() };
    const result = await mammoth.convertToHtml(input, {
      styleMap: ['p => p:fresh'],
      includeDefaultStyleMap: false,
      includeEmbeddedStyleMap: false,
      ignoreEmptyParagraphs: false,
      convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
    });
    const template = document.createElement('template');
    template.innerHTML = result.value;
    const body = template.content;
    // With every body paragraph mapped to <p>, these lists contain notes and comments.
    const notes = body.querySelectorAll('ol, dl, a[id^="footnote-ref-"], a[id^="endnote-ref-"]');
    for (const note of notes) note.remove();
    for (const lineBreak of body.querySelectorAll('br')) lineBreak.replaceWith('\n');
    return [...body.querySelectorAll('p')].flatMap(paragraph =>
      (paragraph.textContent ?? '').split('\n')
    );
  } catch {
    throw new Error(`无法读取「${file.name}」的 Word 正文，请确认文件可打开且未加密，或另存为 .docx 后重试`);
  }
}
