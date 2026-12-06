import { ReportFooter } from './inspector/ReportFooter';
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

function InspectorBody({ comparison, review }: InspectorProps) {
  if (comparison.activeFamily === 'table' && !comparison.tableText) {
    return <WorkbookInspector comparison={comparison.workbook} review={review} />;
  }

  if (isPagedFormat(comparison.activeFamily)) {
    return <PageInspector comparison={comparison.pageComparison} review={review} />;
  }

  if (comparison.textMode === 'ov' && comparison.overview) {
    return (
      <OverviewInspector review={review} jump={comparison.focusOverview}
        versions={comparison.versions}
        overview={comparison.overview}
        selectedOverviewRow={comparison.selectedOverviewRow}
        marks={review.marks}
        onToggleMark={review.handleToggleMark}
        onJumpPairFromOverviewRow={comparison.handleJumpFromOverview}
      />
    );
  }

  const { leftVer, rightVer, tableText, options } = comparison;
  const scope = JSON.stringify([review.aiScope, leftVer?.revision ?? leftVer?.id,
    rightVer?.revision ?? rightVer?.id, tableText?.[0].id, options]);
  return (
    <PairInspector key={scope}
      diff={comparison.pairDiff}
      filter={comparison.filter}
      onFilterChange={comparison.changeFilter}
      activeChangeIdx={comparison.activeChangeIdx}
      reveal={comparison.inspectorReveal}
      onSelectChange={comparison.jumpToChange}
      marks={review.marks}
      onToggleMark={review.handleToggleMark}
      review={review}
      onJumpNextUnjudged={review.handleJumpNextUnjudged}
    />
  );
}

export function Inspector(props:InspectorProps) {
  if (props.comparison.activeFamily==='image') return <ImageInspector imageStats={props.imageStats}/>;
  return <aside className="review-sidebar"><InspectorBody {...props}/><ReportFooter review={props.review}/></aside>;
}
