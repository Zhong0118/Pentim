import { isPagedFormat } from '../lib/format';
import { useState } from 'react';
import type { ImageStats } from '../types/pentim';
import type { Comparison } from '../workspace/useComparison';
import type { Review } from '../workspace/useReview';
import { OriginalPair } from './original/OriginalPair';
import { ImageDiffView } from './ImageDiffView';
import { Inspector } from './Inspector';
import { OverviewView } from './OverviewView';
import { PagedSheetText } from './PagedSheetText';
import { WorkbookDiffView } from './WorkbookDiffView';
import { PageDiffView } from './PageDiffView';
import { SplitDiffView } from './SplitDiffView';
import { UnifiedDiffView } from './UnifiedDiffView';
import { VersionBar } from './VersionBar';

interface WorkspaceProps {
  comparison: Comparison;
  review: Review;
  inspectorOpen: boolean;
}

export function ComparisonWorkspace({ comparison, review, inspectorOpen }: WorkspaceProps) {
  const {
    activeFamily, versions, leftVer, rightVer, baseId, selectBase, handleSelectSide,
    handleSwapCompare, handleJumpFromOverview, onlyChanged, setOnlyChanged,
    textMode, imageMode, pairDiff, overview, selectedOverviewRow, overviewScrollRef,
    setSelectedOvKey, activeChangeIdx, flashNonce, jumpToChange,
  } = comparison;
  const [imageStats, setImageStats] = useState<ImageStats | null>(null);

  return (
    <main
      className="workspace-shell" data-sidebar={inspectorOpen}
    >
      <section
        className="flex min-h-0 min-w-0 flex-col"
        style={{ background: 'var(--surface)' }}
      >
        <VersionBar
          mode={activeFamily === 'table' ? 'split' : activeFamily === 'image' ? 'image' : textMode}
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

        {activeFamily === 'image' && leftVer && rightVer ? (
          <ImageDiffView
            left={leftVer}
            right={rightVer}
            mode={imageMode}
            onStats={setImageStats}
          />
        ) : activeFamily === 'table' ? (
          <WorkbookDiffView comparison={comparison.workbook} plain={comparison.tableText && pairDiff && <PagedSheetText key={comparison.tableText[0].id + comparison.tableText[1].id} sides={comparison.tableText} diff={pairDiff} index={activeChangeIdx} nonce={flashNonce} select={jumpToChange}/>} marks={review.marks} />
        ) : isPagedFormat(activeFamily) && leftVer && rightVer ? (
          <PageDiffView {...comparison.pageComparison} versions={[leftVer, rightVer]} sourceMode={comparison.sourceMode} pdfRerun={comparison.pdfRerun} />
        ) : activeFamily === 'word' && textMode === 'split' && comparison.sourceMode === 'original' && leftVer?.file && rightVer?.file ? (
          <OriginalPair left={leftVer} right={rightVer} diff={pairDiff} active={activeChangeIdx} nonce={flashNonce} onSelect={jumpToChange}/>
        ) : textMode === 'ov' && overview ? (
          <OverviewView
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
            left={leftVer}
            right={rightVer}
            diff={pairDiff}
            activeChangeIdx={activeChangeIdx}
            flashNonce={flashNonce}
            onSelectChange={(idx) => jumpToChange(idx, false)}
          />
        ) : null}
      </section>

      {inspectorOpen && <Inspector comparison={comparison} review={review} imageStats={imageStats} />}
    </main>
  );
}
