import { DisagreementSummary } from './DisagreementSummary';
import type { Review } from '../../workspace/useReview';
import type { DocumentVersion, OverviewResult, OverviewRow, ReviewMark } from '../../types/pentim';
import { VersionTag, renderMarkdownLine, versionLetter } from '../BrandMarks';
import { MarkButtons, ReviewComment, ReviewProgress } from './ReviewControls';

interface OverviewInspectorProps {
  review:Review; jump:(key:string)=>void;
  versions: DocumentVersion[];
  overview: OverviewResult;
  selectedOverviewRow: OverviewRow | null;
  marks: Record<string, ReviewMark>;
  onToggleMark: (key: string, mark: ReviewMark) => void;
  onJumpPairFromOverviewRow: (id: string, row: OverviewRow) => void;
}

export function OverviewInspector({
  review,jump,versions, overview, selectedOverviewRow, marks, onToggleMark, onJumpPairFromOverviewRow,
}: OverviewInspectorProps) {
  const changedRows = overview.rows.filter((r) => r.changed);
  const judgedCount = changedRows.filter((r) => Boolean(marks[r.reviewKey])).length;
  const okCount = changedRows.filter((r) => marks[r.reviewKey] === 'ok').length;
  const doubtCount = changedRows.filter((r) => marks[r.reviewKey] === 'doubt').length;
  const row = selectedOverviewRow ?? changedRows[0] ?? null;

  return (
    <div
      className="flex min-h-0 flex-col border-l"
      style={{ background: 'var(--sidebar)', borderColor: 'var(--border)' }}
    >
      <div className="border-b px-3.5 py-2.5" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-baseline gap-2">
          <strong className="text-[12.5px] font-semibold">
            {row
              ? row.type === 'insert'
                ? '新增区块分歧'
                : `第 ${row.baseLineIdx + 1} 行 · 多版本对照`
              : '多版本总览'}
          </strong>
          <span
            className="ml-auto text-[11.5px] tabular-nums"
            style={{ color: 'var(--text-2)' }}
          >
            已判断 {judgedCount} / {changedRows.length}
          </span>
        </div>
        <ReviewProgress current={row ? changedRows.indexOf(row) : -1} markAt={i => marks[changedRows[i].reviewKey]} select={i => jump(changedRows[i].key)}
          total={changedRows.length} okCount={okCount} doubtCount={doubtCount} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3.5">
        <DisagreementSummary key={JSON.stringify([review.aiScope,overview.baseId,versions.map(v => v.revision ?? v.id)])} review={review} jump={jump} overview={overview} versions={versions}/>
        {row ? (
          <>
            <div>
              <div
                className="flex justify-between text-[11.5px]"
                style={{ color: 'var(--text-3)' }}
              >
                <span>基准 {versionLetter(versions, overview.baseId)} 原文</span>
                <span>
                  {row.type === 'insert' ? '新增位置' : `第 ${row.baseLineIdx + 1} 行`}
                </span>
              </div>
              <div
                className="mt-1.5 rounded-[6px] border px-2.5 py-2 text-[12.5px] leading-[1.6] break-words"
                style={{
                  background: 'var(--surface-elev)',
                  borderColor: 'var(--border)',
                }}
              >
                {row.baseText}
              </div>
            </div>

            {row.groups.length > 0 && (
              <div className="flex flex-col gap-2">
                <div
                  className="flex justify-between text-[11.5px]"
                  style={{ color: 'var(--text-3)' }}
                >
                  <span>{row.groups.length} 种处理方式</span>
                  <span>点击进入并排</span>
                </div>
                {row.groups.map((g) => (
                  <div
                    key={g.key}
                    className="rounded-[6px] border px-2.5 py-2"
                    style={{
                      background: 'var(--surface-elev)',
                      borderColor: 'var(--border-soft)',
                    }}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                      {g.versionIds.map((vid) => (
                        <button
                          key={vid}
                          type="button"
                          onClick={() => onJumpPairFromOverviewRow(vid, row)}
                          className="inline-flex items-center gap-1 rounded-[4px] hover:underline"
                          style={{ color: 'var(--blue-ink)' }}
                        >
                          <VersionTag
                            letter={versionLetter(versions, vid)}
                            accent={vid === overview.otherIds[0]}
                          />
                          <span>
                            看 {versionLetter(versions, overview.baseId)}↔
                            {versionLetter(versions, vid)}
                          </span>
                        </button>
                      ))}
                    </div>
                    <div
                      className="text-[12.5px] leading-[1.55] break-words"
                      style={{
                        color:
                          g.kind === 'd'
                            ? 'var(--del-ink)'
                            : g.kind === 'a'
                              ? 'var(--add-ink)'
                              : 'var(--text)',
                      }}
                    >
                      {g.kind === 'm' && g.mergedSegs
                        ? renderMarkdownLine(g.text, g.mergedSegs)
                        : <span className="whitespace-pre-wrap">{g.text}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {row.changed && (
              <div className="flex items-center gap-1.5 pt-1">
                <MarkButtons mark={marks[row.reviewKey]} onToggle={mark => onToggleMark(row.reviewKey, mark)} />
              </div>
            )}
            {row.changed && <ReviewComment key={row.reviewKey} sig={row.reviewKey} review={review}/>}
          </>
        ) : (
          <div className="text-[12.5px]" style={{ color: 'var(--text-3)' }}>
            点击左侧总览任意改动行查看跨版本详情。
          </div>
        )}
      </div>
    </div>
  );
}
