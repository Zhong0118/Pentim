import { isPagedFormat } from '../lib/format';
import type { ImageStats } from '../types/pentim';
import type { Comparison } from '../workspace/useComparison';
import type { Review } from '../workspace/useReview';
import { ImageInspector } from './inspector/ImageInspector';
import { OverviewInspector } from './inspector/OverviewInspector';
import { WorkbookInspector } from './inspector/WorkbookInspector';
import { PageInspector } from './inspector/PageInspector';
import { PairInspector } from './inspector/PairInspector';

interface InspectorProps {
  comparison: Comparison;
  review: Review;
  imageStats: ImageStats | null;
}

export function Inspector({ comparison, review, imageStats }: InspectorProps) {
  if (comparison.activeFamily === 'image') {
    return <ImageInspector imageStats={imageStats} />;
  }

  if (comparison.activeFamily === 'table') {
    return <WorkbookInspector comparison={comparison.workbook} review={review} />;
  }

  if (isPagedFormat(comparison.activeFamily)) {
    return <PageInspector comparison={comparison.pageComparison} review={review} />;
  }

  if (comparison.textMode === 'ov' && comparison.overview) {
    return (
      <OverviewInspector
        versions={comparison.versions}
        overview={comparison.overview}
        selectedOverviewRow={comparison.selectedOverviewRow}
        marks={review.marks}
        onToggleMark={review.handleToggleMark}
        onJumpPairFromOverviewRow={comparison.handleJumpFromOverview}
      />
    );
  }

  return (
    <PairInspector
      diff={comparison.pairDiff}
      filter={comparison.filter}
      onFilterChange={comparison.changeFilter}
      activeChangeIdx={comparison.activeChangeIdx}
      onSelectChange={comparison.jumpToChange}
      marks={review.marks}
      onToggleMark={review.handleToggleMark}
      aiMap={review.aiMap}
      onRequestAi={review.handleRequestAi}
      onCopySummary={review.handleCopySummary}
      onJumpNextUnjudged={review.handleJumpNextUnjudged}
    />
  );
}
