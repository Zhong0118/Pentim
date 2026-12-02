import { useCallback, useMemo, useRef, useState } from 'react';
import { isTauriRuntime } from './lib/fileIO';
import { RECENT_PRESETS } from './lib/sampleData';
import { versionLetter } from './components/BrandMarks';
import { ComparisonWorkspace } from './components/ComparisonWorkspace';
import { CategoryNav } from './components/import/CategoryNav';
import { FolderCompare } from './components/import/FolderCompare';
import { HomeView } from './components/HomeView';
import { SettingsDialog } from './components/SettingsDialog';
import { StatusBar } from './components/StatusBar';
import { Toolbar } from './components/Toolbar';
import { useAppCommands } from './workspace/useAppCommands';
import { useComparison } from './workspace/useComparison';
import { usePreferences } from './workspace/usePreferences';
import { useReview } from './workspace/useReview';
import { useVersionImport } from './workspace/useVersionImport';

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

  const preferences = usePreferences(showToast);
  const comparison = useComparison(showToast);
  const imports = useVersionImport(inTauri, comparison, showToast);
  const review = useReview(comparison, preferences.settings, showToast);
  const { view, versions, activeFamily, textMode, imageMode, pagerInfo } = comparison;
  const openSettings = () => preferences.setSettingsOpen(true);

  const folderHome = view === 'home' && imports.category === 'folder';
  const folderOpenRef = useRef<(() => void) | null>(null);
  const openFile = () => folderHome ? folderOpenRef.current?.() : imports.openNextFile();
  const paste = (text?: string) => { if (!folderHome) void imports.handlePasteText(text); };

  useAppCommands({
    inTauri, comparing: view === 'compare', settingsOpen: preferences.settingsOpen,
    openSettings, goHome: comparison.goHome, openFile,
    paste, stepChange: comparison.stepChange, showToast,
  });

  return (
    <div className="flex h-full flex-col">
      <input
        ref={imports.fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => imports.onFileInput(e.target.files)}
      />

      <Toolbar
        view={view}
        folderHome={folderHome} inTauri={inTauri}
        formatLabel={versions[0]?.formatLabel ?? '自动识别'}
        formatFamily={activeFamily}
        versionCount={versions.length}
        textMode={textMode}
        imageMode={imageMode}
        onTextModeChange={comparison.changeTextMode}
        onImageModeChange={comparison.setImageMode}
        pagerText={pagerInfo.text}
        canPrev={pagerInfo.canPrev}
        canNext={pagerInfo.canNext}
        onPrev={() => comparison.stepChange(-1)}
        onNext={() => comparison.stepChange(1)}
        showPager={pagerInfo.show}
        inspectorOpen={inspectorOpen}
        onToggleInspector={() => setInspectorOpen((v) => !v)}
        onNewCompare={comparison.goHome}
        onOpenFiles={openFile}
        onPasteClipboard={paste}
        onOpenSettings={openSettings}
      />

      {view === 'home' && <CategoryNav selected={imports.category} select={imports.selectCategory}/>}
      <div className={folderHome ? 'flex min-h-0 flex-1' : 'hidden'}>
        <FolderCompare openRef={folderOpenRef} active={folderHome} onCompare={comparison.startCompareWith} onError={showToast}/>
      </div>
      {view === 'home' ? imports.category === 'folder' ? null : (
        <HomeView
          category={imports.category} loading={imports.loading}
          slotA={imports.slotA}
          slotB={imports.slotB}
          extras={imports.extras}
          compatibilityError={imports.compatibilityError}
          recentPresets={RECENT_PRESETS}
          onPickSlot={imports.openFilePicker}
          onDropFiles={imports.onDropFiles}
          onClearSlot={imports.clearSlot}
          onSwapAB={imports.swapSlots}
          onStartCompare={mode => comparison.startCompareWith(imports.stagedVersions, mode)}
          onLoadSamplePreset={preset => comparison.startCompareWith(preset.versions)}
          onFillSampleSlot={imports.fillSampleSlot}
        />
      ) : (
        <ComparisonWorkspace comparison={comparison} review={review} inspectorOpen={inspectorOpen} />
      )}

      <StatusBar
        leftPrimary={imports.ocrProgress ?? (
          view === 'home'
            ? '就绪 · 单窗口专注一组比较'
            : `自动识别：${versions[0]?.formatLabel ?? '纯文本'}`
        )}
        leftSecondary={
          view === 'home'
            ? folderHome ? '递归比较目录与文件内容' : '支持拖拽本地文件或 ⌘V 粘贴文本'
            : activeFamily === 'image'
              ? `${versions.length} 张图片对照`
              : textMode === 'ov'
                ? `多版本总览 · 基准 ${versionLetter(versions, comparison.baseId)}`
                : `同组 ${versions.length} 个版本（${versionLetter(versions, comparison.leftVer?.id ?? '')} → ${versionLetter(versions, comparison.rightVer?.id ?? '')}）`
        }
        hintText={view === 'compare' && activeFamily !== 'image' ? '⌥↑ / ⌥↓ 跳转改动' : undefined}
        showAppendPrompt={view === 'compare' && versions.length < 5}
        onAppendVersion={() => imports.openFilePicker('append-compare')}
        resolvedTheme={preferences.resolvedTheme}
        themePref={preferences.settings.theme}
        onCycleTheme={preferences.cycleTheme}
      />

      {preferences.settingsOpen && <SettingsDialog
        open={preferences.settingsOpen}
        onOpenChange={preferences.setSettingsOpen}
        settings={preferences.settings}
        onSave={preferences.saveSettings}
      />}

      {toastMsg && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-10 left-1/2 z-50 -translate-x-1/2 rounded-[7px] px-3 py-1.5 text-[12px] font-medium"
          style={{
            background: 'var(--text)',
            color: 'var(--surface)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
