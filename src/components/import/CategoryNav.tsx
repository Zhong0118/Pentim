import { FileStack, Folder, Image, Sheet, Type } from 'lucide-react';
import { categories, type Category } from '../../lib/categories';
const icons = { text: Type, document: FileStack, image: Image, table: Sheet, folder: Folder };
export function CategoryNav({ selected, select }: { selected: Category; select: (key: Category) => void }) {
  return <nav className="category-nav" aria-label="比较类型">
    {(Object.keys(categories) as Category[]).map(key => {
      const Icon = icons[key];
      return <button key={key} aria-pressed={key === selected} onClick={() => select(key)}>
        <Icon size={16} strokeWidth={1.75}/>{categories[key].title}</button>;
    })}
  </nav>;
}
