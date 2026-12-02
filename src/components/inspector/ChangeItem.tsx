import type { AiExplanation, DiffChange, ReviewMark } from '../../types/pentim';
import { MarkButtons } from './ReviewControls';

const KIND_LABEL = { m: '修改', a: '新增', d: '删除' } as const;
const KIND_GLYPH = { m: '~', a: '+', d: '−' } as const;

interface ChangeItemProps {
  change: DiffChange;
  selected: boolean;
  mark?: ReviewMark;
  ai?: AiExplanation;
  onSelect: () => void;
  onToggleMark: (mark: ReviewMark) => void;
  onRequestAi: () => void;
}

export function ChangeItem({
  change: ch, selected: isSel, mark, ai, onSelect, onToggleMark, onRequestAi,
}: ChangeItemProps) {
  const symStyle =
    ch.kind === 'a'
      ? { background: 'var(--add-bg)', color: 'var(--add-ink)' }
      : ch.kind === 'd'
        ? { background: 'var(--del-bg)', color: 'var(--del-ink)' }
        : { background: 'var(--mod-bg)', color: 'var(--mod-ink)' };

  return (
    <div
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
        onClick={onSelect}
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
            {ch.changeTag === 'punct' ? '标点调整' : ch.changeTag === 'whitespace' ? '空白变动'
              : ch.changeTag === 'rewrite' ? '整行改写' : KIND_LABEL[ch.kind]}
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
        <div className="review-snippets" data-block={ch.kind !== 'm'}>
          {(ch.kind === 'd' || (ch.kind === 'm' && !!ch.removedSnippet)) && (
            <div data-side="removed"><b>−</b><span>{ch.removedSnippet ?? ch.leftText}</span></div>
          )}
          {(ch.kind === 'a' || (ch.kind === 'm' && !!ch.addedSnippet)) && (
            <div data-side="added"><b>+</b><span>{ch.addedSnippet ?? ch.rightText}</span></div>
          )}
        </div>
      </button>

      {isSel && (
        <div
          className="mt-2.5 border-t pt-2 pl-[22px]"
          style={{ borderColor: 'var(--border-soft)' }}
        >
          <div className="flex items-center gap-1.5">
            <MarkButtons mark={mark} onToggle={onToggleMark} />
            <button
              type="button"
              onClick={onRequestAi} disabled={ai?.status === 'loading'}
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
}
