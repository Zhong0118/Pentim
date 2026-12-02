import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';

interface Props<T extends string> {
  label: string;
  value: T;
  values: readonly T[];
  names: Record<T, string>;
  select: (key: T) => void;
}
export function ChoiceGroup<T extends string>({ label, value, values, names, select }: Props<T>) {
  return (
    <ToggleGroup
      aria-label={label}
      className="view-segment"
      value={[value]}
      onValueChange={(v) => {
        const key = values.find((k) => k === v[0]);
        if (key) select(key);
      }}
    >
      {values.map((k) => (
        <Toggle key={k} value={k}>
          {names[k]}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
