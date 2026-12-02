import type { InlineSegment } from '../types/pentim';

export function BrandStepIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <rect x="1.5" y="2" width="9" height="10.5" rx="2" fill="var(--px-back)" />
      <path
        d="M5.5 4h5v3h3.5v6a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 4 13V5.5A1.5 1.5 0 0 1 5.5 4Z"
        fill="var(--px-front)"
        stroke="var(--blue)"
        strokeWidth="1.3"
      />
    </svg>
  );
}

export function PixelDropMark() {
  return (
    <svg
      width="34"
      height="24"
      viewBox="0 0 34 24"
      aria-hidden="true"
      style={{ shapeRendering: 'crispEdges' }}
      className="shrink-0"
    >
      <rect x="2" y="2" width="15" height="18" fill="var(--px-back)" />
      <path d="M12 4h13v5h6v12H12Z" fill="var(--px-front)" />
      <rect x="25" y="4" width="1" height="5" fill="var(--px-blue)" />
      <rect x="25" y="9" width="6" height="1" fill="var(--px-blue)" />
      <rect x="31" y="9" width="1" height="12" fill="var(--px-blue)" />
      <rect x="15" y="8" width="8" height="2" fill="var(--px-line)" />
      <rect x="15" y="12" width="12" height="2" fill="var(--px-line)" />
      <rect x="15" y="16" width="7" height="2" fill="var(--px-line)" />
    </svg>
  );
}

export function PixelMiniMark() {
  return (
    <svg
      width="16"
      height="12"
      viewBox="0 0 16 12"
      aria-hidden="true"
      style={{ shapeRendering: 'crispEdges' }}
      className="shrink-0"
    >
      <rect x="1" y="1" width="8" height="9" fill="var(--px-back)" />
      <path d="M5 2h6v3h3v6H5Z" fill="var(--px-front)" />
      <rect x="11" y="2" width="1" height="3" fill="var(--px-blue)" />
      <rect x="11" y="5" width="3" height="1" fill="var(--px-blue)" />
      <rect x="14" y="5" width="1" height="6" fill="var(--px-blue)" />
    </svg>
  );
}

export function versionLetter(versions: { id: string }[], id: string): string {
  const idx = versions.findIndex((v) => v.id === id);
  return idx >= 0 ? String.fromCharCode(65 + idx) : '?';
}

export function VersionTag({ letter, accent = false }: { letter: string; accent?: boolean }) {
  return (
    <span
      className="inline-grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-[4px] px-1 text-[11px] font-semibold"
      style={{
        fontFamily: 'var(--mono)',
        background: accent ? 'var(--blue-tint)' : 'var(--mod-bg)',
        color: accent ? 'var(--blue-ink)' : 'var(--mod-ink)',
      }}
    >
      {letter}
    </span>
  );
}

export function renderMarkdownLine(raw: string, segments?: InlineSegment[], markdownHeadings = true) {
  const segs: InlineSegment[] = segments ?? [{ type: 'e', text: raw }];
  const headingMatch = markdownHeadings && raw.match(/^#{1,6}\s/);
  const prefixLen = headingMatch ? headingMatch[0].length : 0;

  let consumed = 0;
  return segs.map((seg, i) => {
    let text = seg.text;
    let mdPrefix = '';
    if (consumed < prefixLen) {
      const take = Math.min(prefixLen - consumed, text.length);
      mdPrefix = text.slice(0, take);
      text = text.slice(take);
    }
    consumed += seg.text.length;

    return (
      <span key={i}>
        {mdPrefix ? (
          <span style={{ color: 'var(--text-3)', fontWeight: 400 }}>{mdPrefix}</span>
        ) : null}
        {text ? (
          seg.type === 'd' ? (
            <span className="hl-del">{text}</span>
          ) : seg.type === 'a' ? (
            <span className="hl-add">{text}</span>
          ) : (
            text
          )
        ) : null}
      </span>
    );
  });
}

export function headingClass(raw: string | null | undefined): string {
  if (!raw) return '';
  if (raw.startsWith('# ')) return 'text-[16.5px] font-semibold pt-[3px] pb-[3px]';
  if (raw.startsWith('## ')) return 'text-[14px] font-semibold';
  return '';
}
