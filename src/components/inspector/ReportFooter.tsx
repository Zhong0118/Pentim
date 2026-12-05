import { Menu } from '@base-ui/react/menu';
import { Copy, Download } from 'lucide-react';
import type { Review } from '../../workspace/useReview';

export function ReportFooter({ review }: { review: Review }) {
  return (
    <footer className="report-footer">
      <button disabled={review.reportPending} onClick={review.handleCopySummary}>
        <Copy size={14} />
        复制摘要
      </button>
      <Menu.Root>
        <Menu.Trigger disabled={review.reportPending}>
          <Download size={14} />
          导出审阅报告
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="top" align="end" sideOffset={5} className="z-30">
            <Menu.Popup className="picker-menu">
              {(['md', 'html'] as const).map((format) => (
                <Menu.Item key={format} className="picker-item" onClick={() => void review.exportReport(format)}>
                  {format === 'md' ? 'Markdown（.md）' : '独立 HTML（.html）'}
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </footer>
  );
}
