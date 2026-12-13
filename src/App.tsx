import { windows } from './lib/platform';
import { asFile, asFolder } from './lib/importSources';
import { lazy, Suspense, useEffect, useCallback, useMemo, useRef, useState } from 'react';
import { isTauriRuntime } from './lib/fileIO';
import { openPreview } from './lib/preview';
import { capture } from './lib/timeline';
import { RECENT_PRESETS } from './lib/sampleData';
import { versionLetter } from './components/BrandMarks';
import type { FolderRow } from './lib/folders';
import type { FolderPair } from './lib/importSources';
import { FolderCompare } from './components/import/FolderCompare';
import { HomeView } from './components/HomeView';
import { StatusBar } from './components/StatusBar';
import { useUpdater } from './components/UpdateCheck';
import { Toolbar } from './components/Toolbar';
import { useAppCommands } from './workspace/useAppCommands';
import { useHistory } from './workspace/useHistory';
import { useComparison } from './workspace/useComparison';
import { useFileRefresh } from './workspace/useFileRefresh';
import { usePreferences } from './workspace/usePreferences';
import { useReview } from './workspace/useReview';
import { useVersionImport } from './workspace/useVersionImport';

const TimelineDialog = lazy(() => import('./components/TimelineDialog'));
const ComparisonWorkspace = lazy(() => import('./components/ComparisonWorkspace').then(m => ({ default: m.ComparisonWorkspace })));

const SettingsDialog = lazy(() => import('./components/SettingsDialog').then(m => ({ default: m.SettingsDialog })));
const ImportErrorDialog = lazy(() => import('./components/import/ImportErrorDialog'));

export function App() {
  const inTauri = useMemo(() => isTauriRuntime(), []);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 1900);
  }, []);

  const updater = useUpdater();
  const preferences = usePreferences(showToast);
  const comparison = useComparison(showToast, preferences.settings.defaultViews);
  const [folders, setFolders] = useState<FolderPair | null>(null);
  const [folderRows,setFolderRows] = useState<FolderRow[]>();
  const [importError, setImportError] = useState('');
  const imports = useVersionImport(inTauri, comparison, (pair, rows) => { setFolderRows(rows); setFolders(pair); comparison.showFolder(); },
    setImportError, () => { setFolders(null); comparison.goHome(); });
  const history = useHistory(comparison, folders);
  const review = useReview(comparison, preferences.settings, preferences.storageState === 'ready', preferences.activatePreset, showToast);
  const { view, versions, activeFamily, textMode } = comparison;
  const tracking = !!versions[0]?.path && versions.length === 2 && versions[0].path === versions[1].path;
  const [timeline, setTimeline] = useState(false);
  const [snapshotError, setSnapshotError] = useState('');
  const anchor = view === 'compare' && versions[0]?.path ? versions[0].snapshot : undefined;
  const tracked = anchor && versions[1]?.path === versions[0]?.path ? versions[1] : undefined;
  useEffect(() => {
    setSnapshotError('');
    if (!anchor || !tracked || tracked.file === versions[0]?.file) return;
    let current = true;
    capture(tracked, anchor).catch(e => { if (current) setSnapshotError('快照未保存 · ' + String(e)); });
    return () => { current = false; };
  }, [anchor, tracked]);
  const refreshStatus = useFileRefresh(inTauri && view === 'compare' && !imports.busy && versions.some(v => v.path),
    comparison.currentSources, comparison.replaceSources, showToast);
  const openSettings = () => preferences.setSettingsOpen(true);

  function goBack() {
    if (view === 'compare' && folders) { imports.reset(); comparison.showFolder(); return; }
    imports.reset(view === 'folder' && folders ? folders.map(asFolder) : versions.map(asFile));
    setFolders(null);
    comparison.goHome(view === 'compare');
  }

  function newComparison() { imports.reset(); setFolders(null); comparison.goHome(); }

  function preview(id?: string) {
    const files = view === 'compare' ? versions : imports.stage.flatMap(s => s?.kind === 'file' ? [s.value] : []);
    const index = files.findIndex(v => v.id === (id ?? (comparison.textMode === 'ov' ? comparison.baseId : comparison.leftVer?.id)));
    const selected = comparison.pageComparison.selected;
    const page = view === 'compare' && selected
      ? files[index] === comparison.rightVer ? selected.rightIndex : selected.leftIndex : 0;
    const slots = view === 'home' ? imports.stage.flatMap((s, i) => s?.kind === 'file' ? [i] : []) : undefined;
    void openPreview({ versions: files, slots, index: Math.max(index, 0), page: page ?? 0,
      sheet: comparison.workbook.sheet?.name }).catch(e => showToast('无法打开预览 · ' + String(e)));
  }

  useAppCommands({
    preview: view === 'compare' || (view === 'home' && imports.stage.some(s => s?.kind === 'file')) ? preview : undefined,
    inTauri, comparing: view === 'compare', modalOpen: timeline || preferences.settingsOpen || !!importError,
    openSettings, goHome: newComparison, openFile: imports.openFiles,
    paste: imports.paste, stepChange: comparison.stepChange, showToast,
  });

  return (
    <div className="flex h-full flex-col"
      onDragOver={event => { if (!inTauri && view === 'compare') event.preventDefault(); }}
      onDrop={event => {
        if (!inTauri && view === 'compare') {
          event.preventDefault();
          if (!preferences.settingsOpen && !importError) imports.drop('next', event.dataTransfer);
        }
      }}>
      <input
        ref={imports.fileInputRef}
        type="file" multiple
        className="hidden"
        onChange={(e) => imports.fileInput(e.target.files)}
      />

      <input type="file" multiple hidden ref={el => { imports.directoryRef.current=el; el?.setAttribute('webkitdirectory',''); }}
        onChange={e=>imports.folderInput(e.target.files)}/>
      <Toolbar comparison={comparison} inTauri={inTauri} fromFolder={!!folders && view==='compare'} inspectorOpen={inspectorOpen}
        onToggleInspector={()=>setInspectorOpen(v=>!v)} onBack={goBack} onSettings={openSettings}/>
      {folders && <div className={view==='folder' ? 'flex min-h-0 flex-1' : 'hidden'}>
        <FolderCompare sources={folders} initialRows={folderRows} active={view==='folder'} sidebar={inspectorOpen}
          onCompare={comparison.startCompareWith} onError={setImportError}/>
      </div>}
      {view==='home' && <HomeView preview={preview} updater={updater} desktop={inTauri} onTimeline={() => setTimeline(true)} history={history} imports={imports} sidebar={inspectorOpen} presets={RECENT_PRESETS}
        onPreset={preset=>comparison.startCompareWith(preset.versions)}/>}
      {view==='compare' && <Suspense fallback={<div className="flex-1" role="status">正在打开比较…</div>}><ComparisonWorkspace preview={preview} comparison={comparison} review={review} inspectorOpen={inspectorOpen} openInspector={() => setInspectorOpen(true)}/></Suspense>}
      {timeline && <Suspense fallback={null}><TimelineDialog path={versions[0]?.path ?? versions[0]?.displayPath}
        close={() => setTimeline(false)} compare={pair => {
          imports.reset(); setFolders(null); comparison.startCompareWith(pair);
        }}/></Suspense>}
      <StatusBar
        onTimeline={view === 'compare' && versions.some(v => v.snapshot) ? () => setTimeline(true) : undefined}
        leftPrimary={imports.ocrProgress ?? refreshStatus ?? (snapshotError || toastMsg) ?? (
          view === 'folder' ? '目录对比' : view === 'home'
            ? imports.busy ? '正在读取版本…' : '就绪'
            : `自动识别：${versions[0]?.formatLabel ?? '纯文本'}`
        )}
        leftSecondary={
          view === 'folder' ? '递归比较目录与文件内容' : view === 'home'
            ? '本机读取与比较'
            : activeFamily === 'image'
              ? `${versions.length} 张图片对照`
              : textMode === 'ov'
                ? `多版本总览 · 基准 ${versionLetter(versions, comparison.baseId)}`
                : `同组 ${versions.length} 个版本（${versionLetter(versions, comparison.leftVer?.id ?? '')} → ${versionLetter(versions, comparison.rightVer?.id ?? '')}）`
        }
        hintText={view !== 'compare' ? undefined : tracking ? 'A 保留导入快照，切回窗口时刷新 B' : versions.length > 2
          ? textMode === 'ov' ? '点版本名查看两份稿件' : '点版本字母切换右侧文件'
          : activeFamily !== 'image' ? windows ? 'Alt+↑ / Alt+↓ 跳转改动' : '⌥↑ / ⌥↓ 跳转改动' : undefined}
        showAppendPrompt={view === 'compare' && versions.length < 5}
        onAppendVersion={() => imports.openFiles()}
        resolvedTheme={preferences.resolvedTheme}
        themePref={preferences.settings.theme}
        onCycleTheme={preferences.cycleTheme}
      />

      {preferences.storageState === 'failed' && <div role="alert" className="migration-error">
        本机模型配置读取失败，请检查存储权限后重试。
        <button className="link-button" onClick={() => void preferences.reload()}>重试读取</button>
      </div>}
      {preferences.settingsOpen && preferences.storageState === 'ready' && <Suspense fallback={null}><SettingsDialog
        updater={updater} open={preferences.settingsOpen}
        onOpenChange={preferences.setSettingsOpen}
        settings={preferences.settings} clearCache={review.clearCache}
        onSave={preferences.saveSettings}
      /></Suspense>}

      {importError && <Suspense fallback={null}><ImportErrorDialog message={importError} close={() => { setImportError(''); imports.dismissError(); }}/></Suspense>}

    </div>
  );
}
