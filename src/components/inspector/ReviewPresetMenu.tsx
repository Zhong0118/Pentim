import { Menu } from '@base-ui/react/menu';
import { Check, ChevronDown } from 'lucide-react';
import type { Review } from '../../workspace/useReview';

export function ReviewPresetMenu({ review }: { review: Review }) {
  return (
    <Menu.Root>
      <Menu.Trigger className="review-preset" aria-label={'切换模型连接，当前为' + review.modelName}>
        <span>{review.modelName}</span>
        <ChevronDown size={12} strokeWidth={1.75} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-30">
          <Menu.Popup className="picker-menu">
            {review.presets.map((p) => (
              <Menu.Item key={p.id} className="picker-item" onClick={() => review.activatePreset(p.id)}>
                <span>{p.id === review.activePreset && <Check size={13} strokeWidth={1.75} />}</span>
                <div className="min-w-0">
                  <strong>{p.name}</strong>
                  <small>{p.model}</small>
                </div>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
