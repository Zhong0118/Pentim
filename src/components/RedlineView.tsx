import { Fragment, useLayoutEffect, useMemo, useRef } from 'react';
import type { Comparison } from '../workspace/useComparison';
import { compileRedline, redlineParagraphs } from '../lib/comparison/redline';

export function RedlineView({ comparison: c }: { comparison: Comparison }) {
  const { leftVer, rightVer, pairDiff, pageComparison: p } = c;
  const pdf = c.activeFamily === 'pdf';
  const sections = useMemo(
    () =>
      pdf
        ? p.textPages.map((page) => ({
            key: page.key,
            label: page.location,
            ...compileRedline(page.key, page.before, page.after, undefined, true),
          }))
        : [{ key: 'word', label: '', ...compileRedline('word', leftVer, rightVer, pairDiff ?? undefined) }],
    [pdf, p.textPages, leftVer, rightVer, pairDiff],
  );
  const paper = useRef<HTMLElement>(null);
  const key = pdf ? p.selected?.key : 'word',
    index = pdf ? p.activeLineChange : c.activeChangeIdx;
  const nonce = pdf ? p.focusNonce : c.flashNonce;
  useLayoutEffect(() => {
    const section = Array.from(paper.current?.querySelectorAll<HTMLElement>('[data-section]') ?? []).find(
      (el) => el.dataset.section === key,
    );
    const target =
      section?.querySelector('[data-change="' + index + '"]') ??
      section?.querySelector('.redline-page') ??
      section;
    target?.scrollIntoView({ block: 'nearest' });
  }, [sections, key, index, nonce]);
  function select(section: string, index: number) {
    if (pdf) p.select(section, index);
    else c.jumpToChange(index, false);
  }
  return (
    <div className="redline-scroll">
      <article ref={paper} className="redline-paper" aria-label="合稿红线">
        {sections.map((s) => (
          <section key={s.key} data-section={s.key}>
            {s.label && (
              <h2 className="redline-page">
                <button onClick={() => p.select(s.key)}>{s.label}</button>
              </h2>
            )}
            {s.missing && (
              <>
                <p className="redline-warning">此页扫描区域缺少可比较的文字，请切换到原件对照核对或重跑 OCR</p>
                {s.available.map(
                  (lines, i) =>
                    lines.length > 0 && (
                      <p data-find="" key={i}>
                        {i ? '修订稿' : '原稿'} · {lines.join('\n')}
                      </p>
                    ),
                )}
              </>
            )}
            {redlineParagraphs(s.blocks).map((paragraph, i) => {
              const Tag = (['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const)[paragraph[0].level] ?? 'p';
              return (
                <Tag key={i} className="redline-paragraph">
                  {paragraph.map((b, line) => (
                    <Fragment key={line}>
                      {line > 0 && <br />}
                      <span
                        data-find=""
                        data-change={b.change ?? undefined}
                        aria-current={(s.key === key && b.change === index) || undefined}
                        onClick={() => b.change !== null && select(s.key, b.change)}
                      >
                        {b.segments.map((part, n) =>
                          part.type === 'd' ? (
                            <del key={n}>{part.text}</del>
                          ) : part.type === 'a' ? (
                            <ins key={n}>{part.text}</ins>
                          ) : (
                            part.text
                          ),
                        )}
                      </span>
                    </Fragment>
                  ))}
                </Tag>
              );
            })}
          </section>
        ))}
      </article>
    </div>
  );
}
