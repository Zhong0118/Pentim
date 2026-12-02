import { Check, Columns2, FileImage, FileText, FoldVertical, GalleryHorizontalEnd, Grid2X2, Scan, Layers2, ListOrdered } from 'lucide-react';
import type { Category } from '../../lib/categories';
const choices = {
  text: [['split', '并排', '左右标出增删', Columns2], ['uni', '合并校对', '在一份正文中审阅', FoldVertical]],
  document: [['original', '原件对照', '保留排版，逐处核对', FileImage], ['body', '正文差异', '逐行查看文字改动', FileText]],
  table: [['aligned', '内容对齐', '识别插入与移动的行', Grid2X2], ['address', '按行号', '比较相同地址的单元格', ListOrdered]],
  image: [['curtain', '卷帘', '拖动分界线', GalleryHorizontalEnd], ['split', '并排', '对照两张原图', Columns2], ['pixel', '像素差异', '查看变化区域', Layers2]],
} as const;
export function ModePicker({ category, value, pixels, onChange }: { category: Exclude<Category, 'folder'>; value: string; pixels: boolean; onChange: (value: string) => void }) {
  const options = pixels ? [...choices[category], ['pixels', '页面像素', '核对图片与排版', Scan] as const] : choices[category];
  return <div className="mode-options" aria-label="比较方式">{options.map(([key, title, detail, Icon]) =>
    <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
      <Icon size={21} strokeWidth={1.75}/><span><strong>{title}</strong><small>{detail}</small></span>
      {value === key && <Check className="ml-auto" size={14} strokeWidth={1.75}/>}
    </button>)}</div>;
}
