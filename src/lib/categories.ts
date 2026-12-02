import type { FormatFamily } from '../types/pentim';

export const categories = {
  text: { title: '文本', extensions: '', hint: '文本、Markdown、代码或剪贴板' },
  document: { title: '文档', extensions: '.pdf,.docx,.pptx', hint: 'PDF、Word 或 PowerPoint' },
  image: { title: '图片', extensions: '.png,.jpg,.jpeg,.webp,.gif,.svg', hint: 'PNG、JPEG、WebP、GIF 或 SVG' },
  table: { title: 'Excel', extensions: '.xlsx,.xls', hint: 'Excel 工作簿（.xlsx、.xls）' },
  folder: { title: '文件夹', extensions: '', hint: '比较文件夹及其子目录' },
} as const;
export type Category = keyof typeof categories;
export const categoryOf = (family: FormatFamily) =>
  family === 'word' || family === 'presentation' || family === 'pdf' ? 'document' : family;
