import { useEffect, useRef } from 'react';
import type { DocumentVersion, OverviewResult, PairDiffResult } from '../types/pentim';
import { headingClass, renderMarkdownLine, versionLetter } from './BrandMarks';

interface UnifiedDiffViewProps {
  onlyChanges?: boolean;
  versions: DocumentVersion[];
  left: DocumentVersion;
  right: DocumentVersion;
  diff: PairDiffResult;
  overview?: OverviewResult | null;
  activeChangeIdx: number;
  flashNonce: number;
  onSelectChange: (changeIdx: number) => void;
}

export function UnifiedDiffView({
  versions, onlyChanges = false,
  left,
  right,
  diff,
  overview,
  activeChangeIdx,
  flashNonce,
  onSelectChange,
}: UnifiedDiffViewProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const leftLines = left.lines ?? [];
  const rightLines = right.lines ?? [];

  useEffect(() => {
    const sc = scrollerRef.current;
    if (!sc) return;
    const target = sc.querySelector<HTMLElement>(`[data-change-first="${activeChangeIdx}"]`);
    if (target) {
      sc.scrollTop = Math.max(0, target.offsetTop - sc.clientHeight * 0.3);
    }
  }, [activeChangeIdx, flashNonce, left.id, right.id]);

  // Peer notes when 3+ versions are present and overview base matches left
  const peerHintForLine = (leftIdx: number | null): string | null => {
    if (!overview || overview.baseId !== left.id || leftIdx == null) return null;
    const ovRow = overview.rows.find((r) => r.type === 'line' && r.baseLineIdx === leftIdx);
    if (!ovRow || !ovRow.changed) return null;
    const otherPeers = versions.filter((v) => v.id !== left.id && v.id !== right.id);
    if (otherPeers.length === 0) return null;

    const rightText =
      diff.rows.find((r) => r.leftIdx === leftIdx && r.rightIdx != null)?.rightIdx != null
        ? rightLines[diff.rows.find((r) => r.leftIdx === leftIdx)!.rightIdx!]
        : null;

    const sameAsRight: string[] = [];
    const different: string[] = [];
    for (const p of otherPeers) {
      const st = ovRow.statuses[p.id];
      const lbl = versionLetter(versions, p.id);
      if (st === 's') continue;
      const g = ovRow.groups.find((gr) => gr.versionIds.includes(p.id));
      if (!g) continue;
      if (g.kind === 'd' && rightText == null) sameAsRight.push(lbl);
      else if (g.kind === 'm' && g.text === rightText) sameAsRight.push(lbl);
      else different.push(g.kind === 'd' ? `${lbl} 删除此行` : `${lbl} 另有改法`);
    }

    const parts: string[] = [];
    if (sameAsRight.length > 0) parts.push(`${sameAsRight.join(' / ')} 改法相同`);
    if (different.length > 0) parts.push(different.join(' · '));
    return parts.length > 0 ? parts.join(' · ') : null;
  };

  const seenFirst = new Set<number>();

  return (
    <div ref={scrollerRef} className="flex min-h-0 flex-1 justify-center overflow-auto px-8 py-4">
      <article className="w-full max-w-[760px] pb-[35vh]">
        {diff.rows.map((row, idx) => {
          if (onlyChanges && row.kind === 's') return null;
          const isCur = row.changeIdx != null && row.changeIdx === activeChangeIdx;
          const isFirst =
            row.changeIdx != null && !seenFirst.has(row.changeIdx)
              ? (seenFirst.add(row.changeIdx), true)
              : false;

          const lt = row.leftIdx != null ? leftLines[row.leftIdx] : null;
          const rt = row.rightIdx != null ? rightLines[row.rightIdx] : null;
          const peerHint = row.kind !== 's' ? peerHintForLine(row.leftIdx) : null;

          if (row.kind === 's') {
            return (
              <div
                key={idx}
                className="grid grid-cols-[36px_20px_minmax(0,1fr)] items-baseline py-[2.5px] pr-3"
              >
                <span
                  className="pr-2 text-right text-[11.5px] tabular-nums select-none"
                  style={{ fontFamily: 'var(--mono)', color: 'var(--text-3)' }}
                >
                  {row.leftIdx != null ? row.leftIdx + 1 : ''}
                </span>
                <span />
                <div
                  data-find="" className={`min-h-[24px] text-[14px] leading-[1.78] whitespace-pre-wrap break-words ${headingClass(lt)}`}
                >
                  {renderMarkdownLine(rt ?? lt ?? '')}
                </div>
              </div>
            );
          }

          return (
            <div
              key={`${idx}-${isCur && flashNonce ? flashNonce : 0}`}
              data-change-first={isFirst ? row.changeIdx : undefined}
              onClick={() => {
                if (row.changeIdx != null) onSelectChange(row.changeIdx);
              }}
              className={`relative cursor-pointer ${isCur ? 'my-0.5' : ''} ${
                isCur && flashNonce > 0 ? 'row-flash' : ''
              }`}
              style={{
                boxShadow: isCur
                  ? 'inset 0 1px 0 var(--blue-ring), inset 0 -1px 0 var(--blue-ring)'
                  : undefined,
                borderRadius: '3px',
              }}
            >
              {isCur && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0.5 bottom-0.5 -left-1.5 w-[3px] rounded-sm"
                  style={{ background: 'var(--blue)' }}
                />
              )}

              {lt != null && (
                <div
                  className="grid grid-cols-[36px_20px_minmax(0,1fr)] items-baseline rounded-[3px] py-[2.5px] pr-3"
                  style={{ background: 'var(--del-bg)' }}
                >
                  <span
                    className="pr-2 text-right text-[11.5px] tabular-nums select-none"
                    style={{ fontFamily: 'var(--mono)', color: 'var(--del-ln)' }}
                  >
                    {(row.leftIdx ?? 0) + 1}
                  </span>
                  <span
                    className="text-center text-[12px] select-none"
                    style={{ fontFamily: 'var(--mono)', color: 'var(--del-ink)' }}
                  >
                    −
                  </span>
                  <div
                    data-find="" className={`min-h-[24px] text-[14px] leading-[1.78] whitespace-pre-wrap break-words ${headingClass(lt)}`}
                  >
                    {renderMarkdownLine(lt, row.kind === 'm' ? row.segsA : undefined)}
                  </div>
                </div>
              )}

              {rt != null && (
                <div
                  className="grid grid-cols-[36px_20px_minmax(0,1fr)] items-baseline rounded-[3px] py-[2.5px] pr-3"
                  style={{ background: 'var(--add-bg)' }}
                >
                  <span
                    className="pr-2 text-right text-[11.5px] tabular-nums select-none"
                    style={{ fontFamily: 'var(--mono)', color: 'var(--add-ln)' }}
                  >
                    {(row.rightIdx ?? 0) + 1}
                  </span>
                  <span
                    className="text-center text-[12px] select-none"
                    style={{ fontFamily: 'var(--mono)', color: 'var(--add-ink)' }}
                  >
                    +
                  </span>
                  <div
                    data-find="" className={`min-h-[24px] text-[14px] leading-[1.78] whitespace-pre-wrap break-words ${headingClass(rt)}`}
                  >
                    {renderMarkdownLine(rt, row.kind === 'm' ? row.segsB : undefined)}
                  </div>
                </div>
              )}

              {peerHint && (
                <div className="grid grid-cols-[36px_20px_minmax(0,1fr)] pt-0.5 pb-1.5">
                  <span />
                  <span />
                  <span className="text-[11.5px]" style={{ color: 'var(--text-3)' }}>
                    同组参照：{peerHint}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </article>
    </div>
  );
}
