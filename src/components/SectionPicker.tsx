import { Menu } from '@base-ui/react/menu';
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

interface Choice { key: string; label: string; detail?: string }
interface Props { inDialog?: boolean; label: string; value: string; options: Choice[]; select: (key: string) => void }
export function SectionPicker({ label, value, options, select, inDialog }: Props) {
  const i = options.findIndex(item => item.key === value);
  return <div className="section-picker">
    <button className="icon-control" disabled={i < 1} aria-label={'上一个' + label} onClick={() => select(options[i-1].key)}><ChevronLeft size={15}/></button>
    <Menu.Root><Menu.Trigger className="picker-trigger" aria-label={'选择' + label}>
      <strong>{label}</strong><span className="truncate">{options[i]?.label}</span><small>{i+1}/{options.length}</small><ChevronDown size={14}/>
    </Menu.Trigger><Menu.Portal><Menu.Positioner align="start" sideOffset={5} className={inDialog ? "z-[60]" : "z-30"}>
      <Menu.Popup className="picker-menu">{options.map(o => <Menu.Item key={o.key} onClick={() => select(o.key)} className="picker-item">
        <span>{value === o.key && <Check size={14}/>}</span><div className="min-w-0"><strong>{o.label}</strong>{o.detail && <small>{o.detail}</small>}</div>
      </Menu.Item>)}</Menu.Popup>
    </Menu.Positioner></Menu.Portal></Menu.Root>
    <button className="icon-control" disabled={i+1 >= options.length} aria-label={'下一个' + label} onClick={() => select(options[i+1].key)}><ChevronRight size={15}/></button>
  </div>;
}
