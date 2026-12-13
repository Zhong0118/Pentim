import { ComparisonTools, FindBar } from './ComparisonTools';
import { useDiffSearch } from '../workspace/useDiffSearch';
import { isPagedFormat } from '../lib/format';
import { lazy, Suspense, useState } from 'react';
import type { ImageStats } from '../types/pentim';
import type { Comparison } from '../workspace/useComparison';
import type { Review } from '../workspace/useReview';
import { Inspector } from './Inspector';
import { OverviewView } from './OverviewView';
import { PagedSheetText } from './PagedSheetText';
import { SplitDiffView } from './SplitDiffView';
import { UnifiedDiffView } from './UnifiedDiffView';
import { VersionBar } from './VersionBar';

const OriginalPair = lazy(() => import('./original/OriginalPair').then(m => ({ default: m.OriginalPair })));

const RedlineView = lazy(() => import('./RedlineView').then(m => ({ default: m.RedlineView })));

const WorkbookDiffView = lazy(() => import('./WorkbookDiffView').then(m => ({ default: m.WorkbookDiffView })));

const PageDiffView = lazy(() => import('./PageDiffView').then(m => ({ default: m.PageDiffView })));

const ImageDiffView = lazy(() => import('./ImageDiffView').then(m => ({ default: m.ImageDiffView })));

interface WorkspaceProps {
  preview: (id: string) => void;
  comparison: Comparison;
  review: Review;
  inspectorOpen: boolean;
  openInspector: () => void;
}

export function ComparisonWorkspace({ preview, comparison, review, inspectorOpen, openInspector }: WorkspaceProps) {
  const {
    activeFamily,
    versions,
    leftVer,
    rightVer,
    baseId,
    selectBase,
    handleSelectSide,
    handleSwapCompare,
    handleJumpFromOverview,
    onlyChanged,
    setOnlyChanged,
    textMode,
    imageMode,
    pairDiff,
    overview,
    selectedOverviewRow,
    overviewScrollRef,
    setSelectedOvKey,
    activeChangeIdx,
    flashNonce,
    jumpToChange,
  } = comparison;
  const [imageStats, setImageStats] = useState<ImageStats | null>(null);

  const find = useDiffSearch(comparison);
  const tools = find.supported && <ComparisonTools c={comparison} find={find} />;
  const redline = comparison.sourceMode === 'redline' && (activeFamily === 'pdf' || activeFamily === 'word');
  return (
    <main className="workspace-shell" data-sidebar={inspectorOpen}>
      <section className="flex min-h-0 min-w-0 flex-col" style={{ background: 'var(--surface)' }}>
        <VersionBar preview={preview}
          mode={
            redline ? 'uni' : activeFamily === 'table' ? 'split' : activeFamily === 'image' ? 'image' : textMode
          }
          versions={versions}
          leftId={leftVer?.id ?? ''}
          rightId={rightVer?.id ?? ''}
          baseId={baseId}
          overview={overview}
          onlyChanged={onlyChanged}
          onToggleOnlyChanged={setOnlyChanged}
          onSelectLeft={(id) => handleSelectSide('L', id)}
          onSelectRight={(id) => handleSelectSide('R', id)}
          onSelectBase={selectBase}
          onSwap={handleSwapCompare}
          onJumpPairFromOverview={(otherId) => handleJumpFromOverview(otherId)}
        />

        <div className="comparison-body">
          {find.open && <FindBar find={find} />}
          <div ref={find.root} tabIndex={-1} className="comparison-results">
            <Suspense fallback={<p role="status" className="p-4">正在载入视图…</p>}>
            {redline ? (
              <RedlineView comparison={comparison} />
            ) : activeFamily === 'image' && leftVer && rightVer ? (
              <ImageDiffView left={leftVer} right={rightVer} mode={imageMode} onStats={setImageStats} />
            ) : activeFamily === 'table' ? (
              <WorkbookDiffView
                setOnlyChanges={comparison.setChangedLinesOnly}
                tools={tools}
                onlyChanges={comparison.changedLinesOnly}
                hit={find.hit}
                comparison={comparison.workbook}
                plain={
                  comparison.tableText &&
                  pairDiff && (
                    <PagedSheetText
                      hit={find.hit}
                      prefix={JSON.stringify(comparison.workbook.sheet?.name)}
                      onlyChanges={comparison.changedLinesOnly}
                      sync={comparison.syncScroll}
                      key={comparison.tableText[0].id + comparison.tableText[1].id}
                      sides={comparison.tableText}
                      diff={pairDiff}
                      index={activeChangeIdx}
                      nonce={flashNonce}
                      select={jumpToChange}
                    />
                  )
                }
                marks={review.marks}
              />
            ) : isPagedFormat(activeFamily) && leftVer && rightVer ? (
              <PageDiffView openInspector={openInspector} textSync={comparison.syncScroll} changedLinesOnly={comparison.changedLinesOnly}
                tools={tools}
                {...comparison.pageComparison}
                versions={[leftVer, rightVer]}
                sourceMode={comparison.sourceMode}
                pdfRerun={comparison.pdfRerun}
              />
            ) : activeFamily === 'word' &&
              textMode === 'split' &&
              comparison.sourceMode === 'original' &&
              leftVer?.file &&
              rightVer?.file ? (
              <OriginalPair
                left={leftVer}
                right={rightVer}
                diff={pairDiff}
                active={activeChangeIdx}
                nonce={flashNonce}
                onSelect={index => { comparison.selectFromWord(index); openInspector(); }}
              />
            ) : textMode === 'ov' && overview ? (
              <OverviewView focus={comparison.overviewFocus}
                versions={versions}
                overview={overview}
                onlyChanged={onlyChanged}
                selectedRowKey={selectedOverviewRow?.key ?? null}
                savedScrollTop={overviewScrollRef.current}
                onSaveScrollTop={(top) => {
                  overviewScrollRef.current = top;
                }}
                onSelectRow={(row) => setSelectedOvKey(row.key)}
                onJumpToPair={handleJumpFromOverview}
                rowMarks={review.marks}
              />
            ) : textMode === 'uni' && pairDiff && leftVer && rightVer ? (
              <UnifiedDiffView
                onlyChanges={comparison.changedLinesOnly}
                versions={versions}
                left={leftVer}
                right={rightVer}
                diff={pairDiff}
                overview={overview}
                activeChangeIdx={activeChangeIdx}
                flashNonce={flashNonce}
                onSelectChange={(idx) => jumpToChange(idx, false)}
              />
            ) : pairDiff && leftVer && rightVer ? (
              <SplitDiffView
                onlyChanges={comparison.changedLinesOnly}
                sync={comparison.syncScroll}
                left={leftVer}
                right={rightVer}
                diff={pairDiff}
                activeChangeIdx={activeChangeIdx}
                flashNonce={flashNonce}
                onSelectChange={(idx) => jumpToChange(idx, false)}
              />
            ) : null}
            </Suspense>
          </div>
          {tools && activeFamily !== 'table' && (redline || !isPagedFormat(activeFamily)) && (
            <div className="bottom-navigation justify-end">{tools}</div>
          )}
        </div>
      </section>

      {inspectorOpen && <Inspector comparison={comparison} review={review} imageStats={imageStats} />}
    </main>
  );
}
