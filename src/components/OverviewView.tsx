import { useLayoutEffect, useRef } from 'react';
import type { DocumentVersion, OverviewResult, OverviewRow, ReviewMark } from '../types/pentim';
import { VersionTag, renderMarkdownLine, versionLetter } from './BrandMarks';

interface OverviewViewProps {
  versions: DocumentVersion[];
  overview: OverviewResult;
  onlyChanged: boolean;
  selectedRowKey: string | null;
  savedScrollTop: number;
  onSaveScrollTop: (top: number) => void;
  onSelectRow: (row: OverviewRow) => void;
  onJumpToPair: (targetVersionId: string, row: OverviewRow, insertText?: string) => void;
  rowMarks: Record<string, ReviewMark>;
}

const GLYPH: Record<'s' | 'm' | 'd' | 'a', string> = {
  s: '·',
  m: '~',
  d: '−',
  a: '+',
};

export function OverviewView({
  versions,
  overview,
  onlyChanged,
  selectedRowKey,
  savedScrollTop,
  onSaveScrollTop,
  onSelectRow,
  onJumpToPair,
  rowMarks,
}: OverviewViewProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Restore scroll position seamlessly when returning from Split/Unified back to Overview
  useLayoutEffect(() => {
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = savedScrollTop;
    }
  }, [overview.baseId, savedScrollTop]);

  const visibleRows = overview.rows.filter(
    (row) => !onlyChanged || row.changed || row.isHeading,
  );
  const colsTemplate = `44px minmax(0,1fr) repeat(${overview.otherIds.length}, 28px) 58px`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Sticky matrix header */}
      <div
        className="grid h-[30px] shrink-0 items-center gap-x-1 border-b pr-3.5 text-[11.5px]"
        style={{
          gridTemplateColumns: colsTemplate,
          background: 'var(--surface-sub)',
          borderColor: 'var(--border)',
          color: 'var(--text-3)',
        }}
      >
        <span />
        <span className="truncate">
          共 {overview.changedLineCount} 行改动
          {overview.insertBlockCount > 0 ? ` + ${overview.insertBlockCount} 处新增` : ''} ·{' '}
          {overview.allChangedCount} 处全部版本有变化（点字母或状态格直达对应并排）
        </span>
        {overview.otherIds.map((id) => (
          <span
            key={id}
            className="text-center font-semibold"
            style={{ fontFamily: 'var(--mono)', color: 'var(--text-2)' }}
          >
            {versionLetter(versions, id)}
          </span>
        ))}
        <span className="text-right">状态</span>
      </div>

      {/* Scrollable flat thread-indented rows (zero nested gray cards) */}
      <div
        ref={scrollerRef}
        onScroll={(e) => onSaveScrollTop(e.currentTarget.scrollTop)}
        className="min-h-0 flex-1 overflow-auto pb-[35vh]"
      >
        {visibleRows.length === 0 ? (
          <div className="px-11 py-10 text-[13px]" style={{ color: 'var(--text-3)' }}>
            所有版本与当前基准内容一致，没有检测到改动。
          </div>
        ) : (
          visibleRows.map((row) => {
            const isSel = row.key === selectedRowKey;
            const mark = rowMarks[row.key];

            return (
              <div
                key={row.key}
                onClick={() => onSelectRow(row)}
                className="relative grid cursor-pointer items-baseline gap-x-1 border-b py-2 pr-3.5 transition-colors hover:bg-[var(--surface-hover)]"
                style={{
                  gridTemplateColumns: colsTemplate,
                  borderColor: 'var(--border-soft)',
                  background: isSel ? 'var(--blue-tint)' : undefined,
                }}
              >
                {isSel && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 left-0 w-[3px]"
                    style={{ background: 'var(--blue)' }}
                  />
                )}

                <span
                  className="pr-2.5 text-right text-[11.5px] tabular-nums select-none"
                  style={{
                    fontFamily: 'var(--mono)',
                    color: row.type === 'insert' ? 'var(--add-ink)' : 'var(--text-3)',
                  }}
                >
                  {row.type === 'insert' ? '+' : row.baseLineIdx + 1}
                </span>

                <div className="min-w-0">
                  <div
                    className={`break-words ${
                      row.type === 'insert' || row.isHeading
                        ? 'text-[12.5px] font-semibold'
                        : 'text-[13.5px] leading-[1.6] font-medium'
                    }`}
                    style={{
                      color:
                        row.type === 'insert' || (!row.changed && row.isHeading)
                          ? 'var(--text-2)'
                          : row.changed
                            ? 'var(--text)'
                            : 'var(--text-2)',
                    }}
                  >
                    {row.type === 'insert'
                      ? row.baseText
                      : renderMarkdownLine(row.baseText)}
                  </div>

                  {row.groups.length > 0 && (
                    <div
                      className="mt-1.5 flex flex-col gap-1 border-l-[1.5px] pl-2.5"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      {row.groups.map((group) => (
                        <div
                          key={group.key}
                          className="flex items-baseline gap-2 text-[13px] leading-[1.58]"
                          style={{
                            color:
                              group.kind === 'd'
                                ? 'var(--del-ink)'
                                : group.kind === 'a'
                                  ? 'var(--add-ink)'
                                  : 'var(--text-2)',
                          }}
                        >
                          <span className="inline-flex shrink-0 gap-1">
                            {group.versionIds.map((vid) => (
                              <button
                                key={vid}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onJumpToPair(
                                    vid,
                                    row,
                                    group.kind === 'a' ? group.text : undefined,
                                  );
                                }}
                                title={`进入 ${versionLetter(versions, overview.baseId)} ↔ ${versionLetter(versions, vid)} 并排对照`}
                                className="rounded-[4px] transition-transform hover:scale-105"
                              >
                                <VersionTag
                                  letter={versionLetter(versions, vid)}
                                  accent={vid === overview.otherIds[0]}
                                />
                              </button>
                            ))}
                          </span>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToPair(
                                group.versionIds[0],
                                row,
                                group.kind === 'a' ? group.text : undefined,
                              );
                            }}
                            className="min-w-0 flex-1 text-left break-words hover:underline"
                          >
                            {group.kind === 'm' && group.mergedSegs
                              ? renderMarkdownLine(group.text, group.mergedSegs)
                              : group.kind === 'a'
                                ? `+ ${group.text}`
                                : group.text}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Clickable status matrix cells */}
                {overview.otherIds.map((vid) => {
                  const st = row.statuses[vid] ?? 's';
                  const isClickable = st !== 's';
                  const cellStyle =
                    st === 'm'
                      ? { background: 'var(--mod-bg)', color: 'var(--mod-ink)' }
                      : st === 'd'
                        ? {
                            background: 'var(--del-bg)',
                            color: 'var(--del-ink)',
                            boxShadow: 'inset 0 0 0 1px var(--del-hl)',
                          }
                        : st === 'a'
                          ? {
                              background: 'var(--add-bg)',
                              color: 'var(--add-ink)',
                              boxShadow: 'inset 0 0 0 1px var(--add-hl)',
                            }
                          : { color: 'var(--text-3)' };

                  return (
                    <button
                      key={vid}
                      type="button"
                      disabled={!isClickable}
                      onClick={(e) => {
                        e.stopPropagation();
                        const ins =
                          row.type === 'insert'
                            ? row.groups.find((g) => g.versionIds.includes(vid))?.text
                            : undefined;
                        onJumpToPair(vid, row, ins);
                      }}
                      title={
                        isClickable
                          ? `点击查看 ${versionLetter(versions, overview.baseId)} ↔ ${versionLetter(versions, vid)} 并排对照`
                          : '与基准相同'
                      }
                      className="grid h-5 w-5 justify-self-center place-items-center rounded-[4px] text-[11.5px] font-bold transition-transform hover:enabled:scale-110 disabled:cursor-default"
                      style={{ fontFamily: 'var(--mono)', ...cellStyle }}
                    >
                      {GLYPH[st]}
                    </button>
                  );
                })}

                <span
                  className="text-right text-[11.5px]"
                  style={{
                    color:
                      mark === 'ok'
                        ? 'var(--add-ink)'
                        : mark === 'doubt'
                          ? 'var(--warn-ink)'
                          : 'var(--text-3)',
                    fontWeight: mark === 'doubt' ? 500 : 400,
                  }}
                >
                  {!row.changed ? '' : mark === 'ok' ? '已认可' : mark === 'doubt' ? '存疑' : '未判断'}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
