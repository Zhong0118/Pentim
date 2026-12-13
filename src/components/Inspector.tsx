import { useEffect, useRef, useState } from 'react';
import { KeyDataInspector } from './inspector/KeyDataInspector';
import { versionLetter } from './BrandMarks';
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
      left={versionLetter(comparison.versions, leftVer.id)}
      right={versionLetter(comparison.versions, rightVer.id)}
      diff={comparison.pairDiff}
      filter={comparison.filter}
      onFilterChange={comparison.changeFilter}
      activeChangeIdx={comparison.activeChangeIdx}
      reveal={comparison.inspectorReveal}
      onSelectChange={comparison.jumpToChange}
      marks={review.marks}
      onToggleMark={review.handleToggleMark}
      review={review}
    />
  );
}

export function Inspector(props:InspectorProps) {
  const [data, setData] = useState(false);
  const main = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!data) main.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
  }, [data]);
  if (props.comparison.activeFamily==='image') return <ImageInspector imageStats={props.imageStats}/>;
  return <aside className="review-sidebar">
    <div className="review-main" ref={main} hidden={data}><InspectorBody {...props}/></div>
    {data && <KeyDataInspector c={props.comparison} review={props.review}/>}
    <ReportFooter review={props.review} data={data} toggle={() => setData(!data)}/>
  </aside>;
}
