import { useLayoutEffect, useRef, useState } from 'react';
import { middleEllipsis } from '../lib/middleEllipsis';

export function FileLabel({ name, path = name }: { name: string; path?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const fullName = useRef<HTMLSpanElement>(null);
  const [label, setLabel] = useState(name);
  useLayoutEffect(() => {
    const el = ref.current!;
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return;
    function fit() {
      const style = getComputedStyle(el);
      ctx!.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const width = el.getBoundingClientRect().width;
      const naturalWidth = fullName.current!.getBoundingClientRect().width;
      setLabel(middleEllipsis(name, width, (s) => s === name ? naturalWidth : ctx!.measureText(s).width));
    }
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(el);
    return () => resize.disconnect();
  }, [name]);
  return (
    <span ref={ref} className="file-label relative" title={path} aria-label={name}>
      {/* Keep intrinsic sizing tied to the full name even while its visible label is shortened. */}
      <span ref={fullName} className="invisible inline-block w-max" aria-hidden="true">{name}</span>
      <span className="absolute inset-0">{label}</span>
    </span>
  );
}
