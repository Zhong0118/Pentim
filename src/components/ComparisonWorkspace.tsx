import { isPagedFormat } from '../lib/format';
import { useState } from 'react';
import type { ImageStats } from '../types/pentim';
import type { Comparison } from '../workspace/useComparison';
import type { Review } from '../workspace/useReview';
import { OriginalPair } from './original/OriginalPair';
import { OriginalButton } from './original/OriginalButton';
import { ImageDiffView } from './ImageDiffView';
import { Inspector } from './Inspector';
import { OverviewView } from './OverviewView';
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
      className="grid min-h-0 flex-1"
      style={{
        gridTemplateColumns: inspectorOpen ? 'minmax(0,1fr) 296px' : 'minmax(0,1fr)',
      }}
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

        {leftVer?.file && rightVer?.file && (isPagedFormat(activeFamily) || activeFamily === 'word' || activeFamily === 'table') &&
          <div className="source-bar">
            {activeFamily === 'table' ? <div className="view-segment" aria-label="行匹配方式">
              {[false, true].map(address => <button key={String(address)} aria-pressed={comparison.byAddress === address}
                onClick={() => comparison.setByAddress(address)}>{address ? '按行号' : '内容对齐'}</button>)}</div>
            : (isPagedFormat(activeFamily) || textMode === 'split') && <div className="view-segment" aria-label="核对方式">
              {(['original', 'body', 'pixels'] as const).filter(mode => mode !== 'pixels' || isPagedFormat(activeFamily)).map(mode =>
                <button key={mode} aria-pressed={comparison.sourceMode === mode} onClick={() => comparison.setSourceMode(mode)}>
                  {{ original: '原件对照', body: '正文差异', pixels: '页面像素' }[mode]}</button>)}</div>}
            <div className="ml-auto flex gap-3"><OriginalButton version={leftVer} label="左侧"/><OriginalButton version={rightVer} label="右侧"/></div>
          </div>}
        {activeFamily === 'image' && leftVer && rightVer ? (
          <ImageDiffView
            left={leftVer}
            right={rightVer}
            mode={imageMode}
            onStats={setImageStats}
          />
        ) : activeFamily === 'table' ? (
          <WorkbookDiffView comparison={comparison.workbook} plain={textMode === 'uni'} marks={review.marks} />
        ) : isPagedFormat(activeFamily) && leftVer && rightVer ? (
          <PageDiffView {...comparison.pageComparison} versions={[leftVer, rightVer]} sourceMode={comparison.sourceMode} />
        ) : activeFamily === 'word' && textMode === 'split' && comparison.sourceMode === 'original' && leftVer?.file && rightVer?.file ? (
          <OriginalPair left={leftVer} right={rightVer} diff={pairDiff} active={activeChangeIdx}/>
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
