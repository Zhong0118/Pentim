import { Check, Copy, HelpCircle } from 'lucide-react';
import type {
  AiExplanation,
  DocumentVersion,
  FilterKind,
  OverviewResult,
  OverviewRow,
  PairDiffResult,
  ReviewMark,
} from '../types/pentim';
import { VersionTag, renderMarkdownLine, versionLetter } from './BrandMarks';

const KIND_LABEL = { m: '修改', a: '新增', d: '删除' } as const;
const KIND_GLYPH = { m: '~', a: '+', d: '−' } as const;

interface InspectorProps {
  mode: 'pair' | 'overview' | 'image';
  versions: DocumentVersion[];
  diff?: PairDiffResult | null;
  overview?: OverviewResult | null;
  selectedOverviewRow?: OverviewRow | null;
  filter: FilterKind;
  onFilterChange: (f: FilterKind) => void;
  activeChangeIdx: number;
  onSelectChange: (idx: number) => void;
  marks: Record<string, ReviewMark>;
  onToggleMark: (sig: string, mark: ReviewMark) => void;
  aiMap: Record<string, AiExplanation>;
  onRequestAi: (sig: string, combinedText: string) => void;
  onCopySummary: () => void;
  onJumpNextUnjudged: () => void;
  onJumpPairFromOverviewRow?: (vid: string, row: OverviewRow, insertText?: string) => void;
  imageStats?: { width: number; height: number; diffPercent: number } | null;
}

export function Inspector({
  mode,
  versions,
  diff,
  overview,
  selectedOverviewRow,
  filter,
  onFilterChange,
  activeChangeIdx,
  onSelectChange,
  marks,
  onToggleMark,
  aiMap,
  onRequestAi,
  onCopySummary,
  onJumpNextUnjudged,
  onJumpPairFromOverviewRow,
  imageStats,
}: InspectorProps) {
  if (mode === 'image') {
    return (
      <aside
        className="flex min-h-0 flex-col border-l"
        style={{ background: 'var(--sidebar)', borderColor: 'var(--border)' }}
      >
        <div className="border-b px-3.5 py-3" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-baseline justify-between">
            <strong className="text-[12.5px] font-semibold">视觉差异概况</strong>
            <span className="text-[11.5px]" style={{ color: 'var(--text-3)' }}>
              像素比对
            </span>
          </div>
        </div>
        <div
          className="grid grid-cols-2 gap-2 border-b px-3.5 py-2.5"
          style={{ background: 'var(--surface-sub)', borderColor: 'var(--border)' }}
        >
          <div>
            <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
              画布尺寸
            </div>
            <div
              className="mt-0.5 text-[13px] font-semibold tabular-nums"
              style={{ fontFamily: 'var(--mono)' }}
            >
              {imageStats ? `${imageStats.width} × ${imageStats.height}` : '计算中…'}
            </div>
          </div>
          <div>
            <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
              像素变化占比
            </div>
            <div
              className="mt-0.5 text-[13px] font-semibold tabular-nums"
              style={{ fontFamily: 'var(--mono)' }}
            >
              {imageStats ? `${imageStats.diffPercent}%` : '—'}
            </div>
          </div>
        </div>
        <div className="p-3.5 text-[12px] leading-[1.6]" style={{ color: 'var(--text-2)' }}>
          支持在顶栏切换「并排」「卷帘」和「像素差异」视角。像素差异视图中蓝色区域表示 RGBA 差值超过阈值的像素点。
        </div>
      </aside>
    );
  }

  if (mode === 'overview' && overview) {
    const changedRows = overview.rows.filter((r) => r.changed);
    const judgedCount = changedRows.filter((r) => Boolean(marks[r.key])).length;
    const okCount = changedRows.filter((r) => marks[r.key] === 'ok').length;
    const doubtCount = changedRows.filter((r) => marks[r.key] === 'doubt').length;
    const row = selectedOverviewRow ?? changedRows[0] ?? null;

    return (
      <aside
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
          <div
            className="mt-2 flex h-[2px] overflow-hidden"
            style={{ background: 'var(--prog-bg)' }}
          >
            <i
              style={{
                width: `${changedRows.length ? (okCount / changedRows.length) * 100 : 0}%`,
                background: 'var(--prog-ok)',
              }}
            />
            <i
              style={{
                width: `${changedRows.length ? (doubtCount / changedRows.length) * 100 : 0}%`,
                background: 'var(--prog-doubt)',
              }}
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3.5">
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
                            onClick={() =>
                              onJumpPairFromOverviewRow?.(
                                vid,
                                row,
                                g.kind === 'a' ? g.text : undefined,
                              )
                            }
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
                          : g.text}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {row.changed && (
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onToggleMark(row.key, 'ok')}
                    aria-pressed={marks[row.key] === 'ok'}
                    className="inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px]"
                    style={{
                      background: marks[row.key] === 'ok' ? 'var(--add-bg)' : 'var(--surface-sub)',
                      color: marks[row.key] === 'ok' ? 'var(--add-ink)' : 'var(--text-2)',
                      boxShadow: `inset 0 0 0 1px ${
                        marks[row.key] === 'ok' ? 'var(--add-hl)' : 'var(--border)'
                      }`,
                    }}
                  >
                    <Check size={12} strokeWidth={1.75} />
                    <span>认可</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleMark(row.key, 'doubt')}
                    aria-pressed={marks[row.key] === 'doubt'}
                    className="inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px]"
                    style={{
                      background:
                        marks[row.key] === 'doubt' ? 'var(--warn-bg)' : 'var(--surface-sub)',
                      color: marks[row.key] === 'doubt' ? 'var(--warn-ink)' : 'var(--text-2)',
                      boxShadow: `inset 0 0 0 1px ${
                        marks[row.key] === 'doubt' ? 'var(--warn-hl)' : 'var(--border)'
                      }`,
                    }}
                  >
                    <HelpCircle size={12} strokeWidth={1.75} />
                    <span>存疑</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="text-[12.5px]" style={{ color: 'var(--text-3)' }}>
              点击左侧总览任意改动行查看跨版本详情。
            </div>
          )}
        </div>
      </aside>
    );
  }

  // Pair / Unified Inspector
  const changes = diff?.changes ?? [];
  const counts = { all: changes.length, m: 0, a: 0, d: 0 };
  for (const c of changes) counts[c.kind]++;

  const okCount = changes.filter((c) => marks[c.sig] === 'ok').length;
  const doubtCount = changes.filter((c) => marks[c.sig] === 'doubt').length;
  const judgedCount = okCount + doubtCount;
  const visible = changes.filter((c) => filter === 'all' || c.kind === filter);
  const remaining = counts.all - judgedCount;

  return (
    <aside
      className="flex min-h-0 flex-col border-l"
      style={{ background: 'var(--sidebar)', borderColor: 'var(--border)' }}
    >
      <div className="shrink-0 border-b px-3.5 pt-2.5" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-baseline gap-2">
          <strong className="text-[12.5px] font-semibold">变化与批注</strong>
          <span className="text-[11.5px] tabular-nums" style={{ color: 'var(--text-3)' }}>
            {counts.all} 处
          </span>
          <span
            className="ml-auto text-[11.5px] tabular-nums"
            style={{ color: 'var(--text-2)' }}
          >
            已判断 {judgedCount} / {counts.all}
          </span>
        </div>

        <div
          className="mt-2 flex h-[2px] overflow-hidden"
          style={{ background: 'var(--prog-bg)' }}
        >
          <i
            style={{
              width: `${counts.all ? (okCount / counts.all) * 100 : 0}%`,
              background: 'var(--prog-ok)',
            }}
          />
          <i
            style={{
              width: `${counts.all ? (doubtCount / counts.all) * 100 : 0}%`,
              background: 'var(--prog-doubt)',
            }}
          />
        </div>

        <div className="mt-2 flex gap-3.5">
          {(
            [
              ['all', '全部'],
              ['m', '修改'],
              ['a', '新增'],
              ['d', '删除'],
            ] as Array<[FilterKind, string]>
          ).map(([k, lbl]) => {
            const active = filter === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => onFilterChange(k)}
                className="border-b-2 pt-1 pb-2 text-[12px] tabular-nums"
                style={{
                  borderColor: active ? 'var(--blue)' : 'transparent',
                  color: active ? 'var(--text)' : 'var(--text-3)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                {lbl} {counts[k]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {visible.length === 0 ? (
          <div className="px-3.5 py-5 text-[12.5px]" style={{ color: 'var(--text-3)' }}>
            当前筛选下没有变化。
          </div>
        ) : (
          visible.map((ch) => {
            const isSel = ch.index === activeChangeIdx;
            const mark = marks[ch.sig];
            const ai = aiMap[ch.sig];
            const symStyle =
              ch.kind === 'a'
                ? { background: 'var(--add-bg)', color: 'var(--add-ink)' }
                : ch.kind === 'd'
                  ? { background: 'var(--del-bg)', color: 'var(--del-ink)' }
                  : { background: 'var(--mod-bg)', color: 'var(--mod-ink)' };

            return (
              <div
                key={ch.sig}
                className="relative border-b px-3.5 py-2.5"
                style={{
                  borderColor: isSel ? 'var(--border)' : 'var(--border-soft)',
                  background: isSel ? 'var(--surface-elev)' : 'transparent',
                }}
              >
                {isSel && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2.5px]"
                    style={{ background: 'var(--blue)' }}
                  />
                )}

                <button
                  type="button"
                  onClick={() => onSelectChange(ch.index)}
                  className="block w-full text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-grid h-4 w-4 shrink-0 place-items-center rounded-[3px] text-[11px] font-bold"
                      style={{ fontFamily: 'var(--mono)', ...symStyle }}
                    >
                      {KIND_GLYPH[ch.kind]}
                    </span>
                    <span
                      className="text-[11.5px] font-semibold"
                      style={{ color: 'var(--text-2)' }}
                    >
                      {KIND_LABEL[ch.kind]}
                    </span>
                    <span
                      className="text-[11px]"
                      style={{ fontFamily: 'var(--mono)', color: 'var(--text-3)' }}
                    >
                      {ch.lineLabel}
                    </span>
                    {mark && (
                      <span
                        className="ml-auto text-[11px]"
                        style={{
                          color: mark === 'ok' ? 'var(--add-ink)' : 'var(--warn-ink)',
                        }}
                      >
                        {mark === 'ok' ? '✓ 认可' : '? 存疑'}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 pl-[22px] text-[12.5px] leading-[1.5] break-words">
                    {ch.summary}
                  </div>
                </button>

                {isSel && (
                  <div
                    className="mt-2.5 border-t pt-2 pl-[22px]"
                    style={{ borderColor: 'var(--border-soft)' }}
                  >
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleMark(ch.sig, 'ok')}
                        aria-pressed={mark === 'ok'}
                        className="inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px]"
                        style={{
                          background: mark === 'ok' ? 'var(--add-bg)' : 'var(--surface-sub)',
                          color: mark === 'ok' ? 'var(--add-ink)' : 'var(--text-2)',
                          boxShadow: `inset 0 0 0 1px ${
                            mark === 'ok' ? 'var(--add-hl)' : 'var(--border)'
                          }`,
                        }}
                      >
                        <Check size={12} strokeWidth={1.75} />
                        <span>认可</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleMark(ch.sig, 'doubt')}
                        aria-pressed={mark === 'doubt'}
                        className="inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px]"
                        style={{
                          background: mark === 'doubt' ? 'var(--warn-bg)' : 'var(--surface-sub)',
                          color: mark === 'doubt' ? 'var(--warn-ink)' : 'var(--text-2)',
                          boxShadow: `inset 0 0 0 1px ${
                            mark === 'doubt' ? 'var(--warn-hl)' : 'var(--border)'
                          }`,
                        }}
                      >
                        <HelpCircle size={12} strokeWidth={1.75} />
                        <span>存疑</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onRequestAi(ch.sig, `${ch.leftText}\n${ch.rightText}`)
                        }
                        className="ml-auto px-1 text-[11.5px] hover:underline"
                        style={{ color: 'var(--blue-ink)' }}
                      >
                        {ai?.status === 'loading'
                          ? '解读中…'
                          : ai?.status === 'done'
                            ? '收起解读'
                            : '解读这处'}
                      </button>
                    </div>

                    {ai?.status === 'done' && (
                      <div
                        className="mt-2.5 border-t pt-2"
                        style={{ borderColor: 'var(--border-soft)' }}
                      >
                        <div
                          className="mb-1 flex justify-between text-[11px]"
                          style={{ color: 'var(--text-3)' }}
                        >
                          <span>校对参考</span>
                          <span>仅供参考</span>
                        </div>
                        {ai.reason && ai.check ? (
                          <>
                            <p
                              className="mt-1 text-[12px] leading-[1.58]"
                              style={{ color: 'var(--text-2)' }}
                            >
                              <strong className="font-semibold" style={{ color: 'var(--text)' }}>
                                可能原因：
                              </strong>
                              {ai.reason}
                            </p>
                            <p
                              className="mt-1 text-[12px] leading-[1.58]"
                              style={{ color: 'var(--text-2)' }}
                            >
                              <strong className="font-semibold" style={{ color: 'var(--text)' }}>
                                值得确认：
                              </strong>
                              {ai.check}
                            </p>
                          </>
                        ) : (
                          <p
                            className="mt-1 text-[12px] leading-[1.58]"
                            style={{ color: 'var(--text-2)' }}
                          >
                            {ai.note}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}

        {counts.all > 0 && filter === 'all' && (
          <div
            className="flex items-center justify-between gap-2 px-3.5 py-3 text-[12px]"
            style={{ color: 'var(--text-2)' }}
          >
            {remaining > 0 ? (
              <>
                <span>还有 {remaining} 处未判断</span>
                <button
                  type="button"
                  onClick={onJumpNextUnjudged}
                  className="font-medium hover:underline"
                  style={{ color: 'var(--blue-ink)' }}
                >
                  下一处未判断
                </button>
              </>
            ) : (
              <>
                <span>
                  {counts.all} 处已审（认可 {okCount} · 存疑 {doubtCount}）
                </span>
                <button
                  type="button"
                  onClick={onCopySummary}
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                  style={{ color: 'var(--blue-ink)' }}
                >
                  <Copy size={12} strokeWidth={1.75} />
                  <span>复制摘要</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
