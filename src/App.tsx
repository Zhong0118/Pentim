import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiExplanation,
  AppSettings,
  DocumentVersion,
  FilterKind,
  ImageCompareMode,
  OverviewRow,
  ReviewMark,
  TextCompareMode,
  ThemePref,
} from './types/pentim';
import { computeOverview, computePairDiff } from './lib/diffEngine';
import {
  createPastedVersion,
  isTauriRuntime,
  openNewNativeWindow,
  pickLocalFilesTauri,
  readBrowserFile,
  readTauriPath,
} from './lib/fileIO';
import { checkCompatibility } from './lib/format';
import { RECENT_PRESETS, SAMPLE_VERSIONS, lookupSampleAiNote } from './lib/sampleData';
import { versionLetter } from './components/BrandMarks';
import { HomeView } from './components/HomeView';
import { ImageDiffView } from './components/ImageDiffView';
import { Inspector } from './components/Inspector';
import { OverviewView } from './components/OverviewView';
import { SettingsDialog } from './components/SettingsDialog';
import { SplitDiffView } from './components/SplitDiffView';
import { StatusBar } from './components/StatusBar';
import { Toolbar } from './components/Toolbar';
import { UnifiedDiffView } from './components/UnifiedDiffView';
import { VersionBar } from './components/VersionBar';

const SETTINGS_KEY = 'pentim.settings.v1';

const DEFAULT_SETTINGS: AppSettings = {
  provider: 'claude',
  apiKey: '',
  baseUrl: 'https://api.anthropic.com',
  model: 'claude-sonnet-4-5',
  sendContextOnly: true,
  theme: 'system',
};

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function App() {
  const inTauri = useMemo(() => isTauriRuntime(), []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingSlotRef = useRef<'a' | 'b' | 'extra' | 'append-compare'>('a');
  const overviewScrollRef = useRef(0);

  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Home staging slots
  const [slotA, setSlotA] = useState<DocumentVersion | null>(null);
  const [slotB, setSlotB] = useState<DocumentVersion | null>(null);
  const [extras, setExtras] = useState<DocumentVersion[]>([]);

  // Active comparison workspace state
  const [view, setView] = useState<'home' | 'compare'>('home');
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [leftId, setLeftId] = useState('');
  const [rightId, setRightId] = useState('');
  const [baseId, setBaseId] = useState('');
  const [textMode, setTextMode] = useState<TextCompareMode>('split');
  const [imageMode, setImageMode] = useState<ImageCompareMode>('curtain');
  const [onlyChanged, setOnlyChanged] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [filter, setFilter] = useState<FilterKind>('all');
  const [activeChangeIdx, setActiveChangeIdx] = useState(0);
  const [flashNonce, setFlashNonce] = useState(0);
  const [selectedOvKey, setSelectedOvKey] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, ReviewMark>>({});
  const [aiMap, setAiMap] = useState<Record<string, AiExplanation>>({});
  const [imageStats, setImageStats] = useState<{
    width: number;
    height: number;
    diffPercent: number;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 1900);
  }, []);

  // Theme resolution
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;

  useEffect(() => {
    document.documentElement.setAttribute(
      'data-theme',
      resolvedTheme === 'dark' ? 'dark' : 'light',
    );
  }, [resolvedTheme]);

  const saveSettings = (next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    showToast('偏好设置已保存');
  };

  const cycleTheme = () => {
    const order: ThemePref[] = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(settings.theme) + 1) % order.length];
    saveSettings({ ...settings, theme: next });
  };

  // Compatibility check on Home
  const stagedVersions = useMemo(
    () => [slotA, slotB, ...extras].filter(Boolean) as DocumentVersion[],
    [slotA, slotB, extras],
  );
  const compatibilityError = useMemo(
    () => checkCompatibility(stagedVersions),
    [stagedVersions],
  );

  // Ingest versions into Home or active Compare session
  const applyIngested = useCallback(
    (target: 'a' | 'b' | 'extra' | 'append-compare', incoming: DocumentVersion[]) => {
      if (incoming.length === 0) return;

      if (target === 'append-compare') {
        const merged = [...versions, ...incoming].slice(0, 5);
        const err = checkCompatibility(merged);
        if (err) {
          showToast(err);
          return;
        }
        setVersions(merged);
        if (merged.length >= 3 && merged[0].family === 'text') {
          setTextMode('ov');
        }
        showToast(`已追加 ${incoming.length} 个版本`);
        return;
      }

      if (incoming.length >= 2) {
        const [first, second, ...rest] = incoming;
        setSlotA(first);
        setSlotB(second);
        setExtras(rest.slice(0, 3));
        return;
      }

      const file = incoming[0];
      if (target === 'a') setSlotA(file);
      else if (target === 'b') setSlotB(file);
      else setExtras((prev) => [...prev, file].slice(0, 3));
    },
    [versions, showToast],
  );

  const openFilePicker = useCallback(
    async (target: 'a' | 'b' | 'extra' | 'append-compare') => {
      if (inTauri) {
        try {
          const loaded = await pickLocalFilesTauri(target !== 'a' && target !== 'b');
          applyIngested(target, loaded);
        } catch (err) {
          showToast(err instanceof Error ? err.message : '打开文件失败');
        }
        return;
      }
      pendingSlotRef.current = target;
      if (fileInputRef.current) {
        fileInputRef.current.multiple = target !== 'a' && target !== 'b';
        fileInputRef.current.value = '';
        fileInputRef.current.click();
      }
    },
    [inTauri, applyIngested, showToast],
  );

  const handleBrowserFileInput = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const loaded = await Promise.all([...files].map(readBrowserFile));
      applyIngested(pendingSlotRef.current, loaded);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '读取文件失败');
    }
  };

  const handleDropFiles = async (
    slot: 'a' | 'b' | 'extra',
    files: FileList,
  ) => {
    try {
      const loaded = await Promise.all([...files].map(readBrowserFile));
      applyIngested(slot, loaded);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '拖入文件读取失败');
    }
  };

  // Native Tauri drag-drop listener & settings event
  useEffect(() => {
    if (!inTauri) return;
    let unlistenDrop: (() => void) | undefined;
    let unlistenSettings: (() => void) | undefined;

    (async () => {
      try {
        const { getCurrentWebview } = await import('@tauri-apps/api/webview');
        const { listen } = await import('@tauri-apps/api/event');
        unlistenDrop = await getCurrentWebview().onDragDropEvent(async (ev) => {
          if (ev.payload.type !== 'drop' || ev.payload.paths.length === 0) return;
          try {
            const loaded = await Promise.all(ev.payload.paths.map(readTauriPath));
            if (view === 'compare') {
              applyIngested('append-compare', loaded);
            } else {
              const target = !slotA ? 'a' : !slotB ? 'b' : 'extra';
              applyIngested(target, loaded);
            }
          } catch (err) {
            showToast(err instanceof Error ? err.message : '读取拖入文件失败');
          }
        });
        unlistenSettings = await listen('pentim://open-settings', () => {
          setSettingsOpen(true);
        });
      } catch {
        // running outside full desktop bridge
      }
    })();

    return () => {
      unlistenDrop?.();
      unlistenSettings?.();
    };
  }, [inTauri, view, slotA, slotB, applyIngested, showToast]);

  const startCompareWith = useCallback((list: DocumentVersion[]) => {
    if (list.length < 2) return;
    setVersions(list);
    setLeftId(list[0].id);
    setRightId(list[1].id);
    setBaseId(list[0].id);
    setFilter('all');
    setActiveChangeIdx(0);
    setSelectedOvKey(null);
    overviewScrollRef.current = 0;
    setTextMode(list.length >= 3 ? 'ov' : 'split');
    setImageMode('curtain');
    setView('compare');
  }, []);

  const handlePasteText = useCallback(
    async (explicitText?: string) => {
      let text = explicitText;
      if (text == null) {
        try {
          text = await navigator.clipboard.readText();
        } catch {
          showToast('请直接按 ⌘V 粘贴剪贴板文本');
          return;
        }
      }
      if (!text?.trim()) {
        showToast('剪贴板里没有文本内容');
        return;
      }
      if (view === 'compare') {
        const nextChar = String.fromCharCode(65 + versions.length);
        applyIngested('append-compare', [createPastedVersion(text, nextChar)]);
        return;
      }
      if (!slotA) {
        setSlotA(createPastedVersion(text, 'A'));
      } else if (!slotB) {
        setSlotB(createPastedVersion(text, 'B'));
      } else if (extras.length < 3) {
        const nextChar = String.fromCharCode(67 + extras.length);
        setExtras((prev) => [...prev, createPastedVersion(text, nextChar)]);
      } else {
        showToast('当前最多支持 5 个同组版本');
      }
    },
    [view, versions.length, slotA, slotB, extras.length, applyIngested, showToast],
  );

  // Active comparison computed data
  const activeFamily = versions[0]?.family ?? 'text';
  const leftVer = versions.find((v) => v.id === leftId) ?? versions[0];
  const rightVer = versions.find((v) => v.id === rightId) ?? versions[1];

  const pairDiff = useMemo(() => {
    if (view !== 'compare' || activeFamily !== 'text' || !leftVer || !rightVer) return null;
    return computePairDiff(leftVer, rightVer);
  }, [view, activeFamily, leftVer, rightVer]);

  const overview = useMemo(() => {
    if (view !== 'compare' || activeFamily !== 'text' || versions.length < 3) return null;
    return computeOverview(versions, baseId || versions[0].id);
  }, [view, activeFamily, versions, baseId]);

  const visibleChanges = useMemo(() => {
    if (!pairDiff) return [];
    return pairDiff.changes.filter((c) => filter === 'all' || c.kind === filter);
  }, [pairDiff, filter]);

  const jumpToChange = useCallback(
    (changeIdx: number, flash = true) => {
      if (!pairDiff || pairDiff.changes.length === 0) return;
      const clamped = Math.max(0, Math.min(changeIdx, pairDiff.changes.length - 1));
      const target = pairDiff.changes[clamped];
      if (filter !== 'all' && target.kind !== filter) {
        setFilter('all');
      }
      setActiveChangeIdx(clamped);
      if (flash) setFlashNonce((n) => n + 1);
    },
    [pairDiff, filter],
  );

  const stepChange = useCallback(
    (delta: 1 | -1) => {
      if (textMode === 'ov' && overview) {
        const changed = overview.rows.filter((r) => r.changed);
        if (changed.length === 0) return;
        const curIdx = changed.findIndex((r) => r.key === selectedOvKey);
        const nextIdx =
          curIdx < 0
            ? delta > 0
              ? 0
              : changed.length - 1
            : Math.max(0, Math.min(changed.length - 1, curIdx + delta));
        setSelectedOvKey(changed[nextIdx].key);
        return;
      }

      if (visibleChanges.length === 0) return;
      const pos = visibleChanges.findIndex((c) => c.index === activeChangeIdx);
      const nextPos =
        pos < 0
          ? delta > 0
            ? 0
            : visibleChanges.length - 1
          : Math.max(0, Math.min(visibleChanges.length - 1, pos + delta));
      jumpToChange(visibleChanges[nextPos].index, true);
    },
    [textMode, overview, selectedOvKey, visibleChanges, activeChangeIdx, jumpToChange],
  );

  // Global keyboard shortcuts & paste
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setView('home');
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 't') {
        if (inTauri) {
          e.preventDefault();
          openNewNativeWindow().catch(() => showToast('新建窗口失败'));
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openFilePicker(view === 'compare' ? 'append-compare' : !slotA ? 'a' : !slotB ? 'b' : 'extra');
        return;
      }
      if (inEditable || settingsOpen) return;

      if (view === 'compare' && e.altKey && e.key === 'ArrowDown') {
        e.preventDefault();
        stepChange(1);
      } else if (view === 'compare' && e.altKey && e.key === 'ArrowUp') {
        e.preventDefault();
        stepChange(-1);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        settingsOpen ||
        (target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable))
      ) {
        return;
      }
      const txt = e.clipboardData?.getData('text/plain');
      if (txt?.trim()) {
        e.preventDefault();
        handlePasteText(txt);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [inTauri, view, slotA, slotB, settingsOpen, openFilePicker, stepChange, handlePasteText, showToast]);

  const handleSwapCompare = () => {
    setLeftId(rightId);
    setRightId(leftId);
    setFilter('all');
    setActiveChangeIdx(0);
    setFlashNonce((n) => n + 1);
    showToast('已交换左右版本');
  };

  const handleSelectSide = (side: 'L' | 'R', id: string) => {
    if (side === 'L') {
      if (id === rightId) setRightId(leftId);
      setLeftId(id);
    } else {
      if (id === leftId) setLeftId(rightId);
      setRightId(id);
    }
    setFilter('all');
    setActiveChangeIdx(0);
    setFlashNonce((n) => n + 1);
  };

  const handleJumpFromOverview = (
    targetVersionId: string,
    row?: OverviewRow,
    insertText?: string,
  ) => {
    const baseVer = versions.find((v) => v.id === baseId) ?? versions[0];
    const targetVer = versions.find((v) => v.id === targetVersionId);
    if (!baseVer || !targetVer) return;

    const computed = computePairDiff(baseVer, targetVer);
    let targetChangeIdx = 0;

    if (row) {
      if (row.type === 'line') {
        const hit = computed.rows.find((r) => r.leftIdx === row.baseLineIdx && r.changeIdx != null);
        if (hit && hit.changeIdx != null) targetChangeIdx = hit.changeIdx;
      } else if (insertText) {
        // Match insertion near row.baseLineIdx so duplicate lines don't jump to the wrong block
        let lastBase = -1;
        for (const r of computed.rows) {
          if (r.leftIdx != null) lastBase = r.leftIdx;
          if (
            r.kind === 'a' &&
            r.rightIdx != null &&
            lastBase === row.baseLineIdx &&
            (targetVer.lines ?? [])[r.rightIdx] === insertText &&
            r.changeIdx != null
          ) {
            targetChangeIdx = r.changeIdx;
            break;
          }
        }
      }
    }

    setLeftId(baseVer.id);
    setRightId(targetVer.id);
    setFilter('all');
    setActiveChangeIdx(targetChangeIdx);
    setTextMode('split');
    setFlashNonce((n) => n + 1);
  };

  const handleToggleMark = (sig: string, mark: ReviewMark) => {
    setMarks((prev) => {
      const next = { ...prev };
      if (next[sig] === mark) delete next[sig];
      else next[sig] = mark;
      return next;
    });
  };

  const handleRequestAi = (sig: string, combinedText: string) => {
    if (aiMap[sig]?.status === 'done') {
      setAiMap((prev) => {
        const next = { ...prev };
        delete next[sig];
        return next;
      });
      return;
    }

    setAiMap((prev) => ({ ...prev, [sig]: { status: 'loading' } }));
    window.setTimeout(() => {
      const builtin = leftVer && rightVer ? lookupSampleAiNote(leftVer.id, rightVer.id, combinedText) : null;
      if (builtin) {
        setAiMap((prev) => ({
          ...prev,
          [sig]: { status: 'done', reason: builtin.reason, check: builtin.check },
        }));
      } else {
        setAiMap((prev) => ({
          ...prev,
          [sig]: {
            status: 'done',
            note: settings.apiKey || settings.provider === 'ollama'
              ? `已读取设置（${settings.provider} · ${settings.model}）。下一步可在 Rust 侧接通 HTTP 流式调用，仅发送当前改动与前后 2 段上下文。`
              : '请先在右上角「偏好设置（⌘,）」中填写模型 API Key 或配置本地 Ollama 后启用实时解读。内置示例仅覆盖「方案初稿 → Claude 改写」方向。',
          },
        }));
      }
    }, 320);
  };

  const handleCopySummary = async () => {
    if (!pairDiff || !leftVer || !rightVer) return;
    const fmt = (idx: number) => {
      const c = pairDiff.changes[idx];
      return `· ${c.lineLabel} ${c.summary}`;
    };
    const okLines = pairDiff.changes.filter((c) => marks[c.sig] === 'ok').map((c) => fmt(c.index));
    const doubtLines = pairDiff.changes
      .filter((c) => marks[c.sig] === 'doubt')
      .map((c) => fmt(c.index));
    const txt = [
      `Pentim 审阅：${leftVer.name} → ${rightVer.name}`,
      `认可（${okLines.length}）：`,
      ...(okLines.length ? okLines : ['（无）']),
      `存疑（${doubtLines.length}）：`,
      ...(doubtLines.length ? doubtLines : ['（无）']),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(txt);
      showToast('已复制审阅摘要');
    } catch {
      showToast('当前环境不允许访问剪贴板');
    }
  };

  const handleJumpNextUnjudged = () => {
    if (!pairDiff) return;
    const total = pairDiff.changes.length;
    for (let offset = 1; offset <= total; offset++) {
      const idx = (activeChangeIdx + offset) % total;
      if (!marks[pairDiff.changes[idx].sig]) {
        jumpToChange(idx, true);
        return;
      }
    }
  };

  // Compute toolbar pager text
  const pagerInfo = useMemo(() => {
    if (view !== 'compare' || activeFamily === 'image') {
      return { show: false, text: '—', canPrev: false, canNext: false };
    }
    if (textMode === 'ov' && overview) {
      const changed = overview.rows.filter((r) => r.changed);
      const pos = changed.findIndex((r) => r.key === selectedOvKey);
      return {
        show: changed.length > 0,
        text: `${pos >= 0 ? pos + 1 : 1} / ${changed.length}`,
        canPrev: pos > 0,
        canNext: changed.length > 1 && pos < changed.length - 1,
      };
    }
    const pos = visibleChanges.findIndex((c) => c.index === activeChangeIdx);
    return {
      show: true,
      text: `${pos < 0 ? '–' : pos + 1} / ${visibleChanges.length}`,
      canPrev: pos > 0,
      canNext: visibleChanges.length > 0 && (pos < 0 || pos < visibleChanges.length - 1),
    };
  }, [view, activeFamily, textMode, overview, selectedOvKey, visibleChanges, activeChangeIdx]);

  const selectedOverviewRow = useMemo(() => {
    if (!overview) return null;
    return (
      overview.rows.find((r) => r.key === selectedOvKey) ??
      overview.rows.find((r) => r.changed) ??
      null
    );
  }, [overview, selectedOvKey]);

  const fillSampleSlot = (slot: 'a' | 'b' | 'extra') => {
    const usedIds = new Set(stagedVersions.map((v) => v.id));
    const next = SAMPLE_VERSIONS.find((v) => !usedIds.has(v.id));
    if (!next) return;
    if (slot === 'a') setSlotA(next);
    else if (slot === 'b') setSlotB(next);
    else setExtras((prev) => [...prev, next].slice(0, 3));
  };

  return (
    <div className="flex h-full flex-col">
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => handleBrowserFileInput(e.target.files)}
      />

      <Toolbar
        view={view}
        inTauri={inTauri}
        formatLabel={versions[0]?.formatLabel ?? '自动识别'}
        formatFamily={activeFamily}
        versionCount={versions.length}
        textMode={textMode}
        imageMode={imageMode}
        onTextModeChange={(mode) => {
          setTextMode(mode);
          if (mode !== 'ov') setFlashNonce((n) => n + 1);
        }}
        onImageModeChange={setImageMode}
        pagerText={pagerInfo.text}
        canPrev={pagerInfo.canPrev}
        canNext={pagerInfo.canNext}
        onPrev={() => stepChange(-1)}
        onNext={() => stepChange(1)}
        showPager={pagerInfo.show}
        inspectorOpen={inspectorOpen}
        onToggleInspector={() => setInspectorOpen((v) => !v)}
        onNewCompare={() => setView('home')}
        onOpenFiles={() => openFilePicker(!slotA ? 'a' : !slotB ? 'b' : 'extra')}
        onPasteClipboard={() => handlePasteText()}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {view === 'home' ? (
        <HomeView
          slotA={slotA}
          slotB={slotB}
          extras={extras}
          compatibilityError={compatibilityError}
          recentPresets={RECENT_PRESETS}
          onPickSlot={openFilePicker}
          onDropFiles={handleDropFiles}
          onClearSlot={(slot) => {
            if (slot === 'a') setSlotA(null);
            else if (slot === 'b') setSlotB(null);
            else setExtras((prev) => prev.filter((_, idx) => idx !== slot));
          }}
          onSwapAB={() => {
            setSlotA(slotB);
            setSlotB(slotA);
          }}
          onStartCompare={() => startCompareWith(stagedVersions)}
          onLoadSamplePreset={(preset) => startCompareWith(preset.versions)}
          onFillSampleSlot={fillSampleSlot}
        />
      ) : (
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
              mode={activeFamily === 'image' ? 'image' : textMode}
              versions={versions}
              leftId={leftVer?.id ?? ''}
              rightId={rightVer?.id ?? ''}
              baseId={baseId}
              overview={overview}
              onlyChanged={onlyChanged}
              onToggleOnlyChanged={setOnlyChanged}
              onSelectLeft={(id) => handleSelectSide('L', id)}
              onSelectRight={(id) => handleSelectSide('R', id)}
              onSelectBase={(id) => {
                setBaseId(id);
                setSelectedOvKey(null);
                overviewScrollRef.current = 0;
              }}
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
                onJumpToPair={(vid, row, ins) => handleJumpFromOverview(vid, row, ins)}
                rowMarks={marks}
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

          {inspectorOpen && (
            <Inspector
              mode={
                activeFamily === 'image'
                  ? 'image'
                  : textMode === 'ov'
                    ? 'overview'
                    : 'pair'
              }
              versions={versions}
              diff={pairDiff}
              overview={overview}
              selectedOverviewRow={selectedOverviewRow}
              filter={filter}
              onFilterChange={(f) => {
                setFilter(f);
                if (pairDiff) {
                  const nextVis = pairDiff.changes.filter((c) => f === 'all' || c.kind === f);
                  if (nextVis.length > 0 && !nextVis.some((c) => c.index === activeChangeIdx)) {
                    setActiveChangeIdx(nextVis[0].index);
                  }
                }
              }}
              activeChangeIdx={activeChangeIdx}
              onSelectChange={(idx) => jumpToChange(idx, true)}
              marks={marks}
              onToggleMark={handleToggleMark}
              aiMap={aiMap}
              onRequestAi={handleRequestAi}
              onCopySummary={handleCopySummary}
              onJumpNextUnjudged={handleJumpNextUnjudged}
              onJumpPairFromOverviewRow={(vid, row, ins) =>
                handleJumpFromOverview(vid, row, ins)
              }
              imageStats={imageStats}
            />
          )}
        </main>
      )}

      <StatusBar
        leftPrimary={
          view === 'home'
            ? '就绪 · 单窗口专注一组比较'
            : `自动识别：${versions[0]?.formatLabel ?? '纯文本'}`
        }
        leftSecondary={
          view === 'home'
            ? '支持拖拽本地文件或 ⌘V 粘贴文本'
            : activeFamily === 'image'
              ? `${versions.length} 张图片对照`
              : textMode === 'ov'
                ? `多版本总览 · 基准 ${versionLetter(versions, baseId)}`
                : `同组 ${versions.length} 个版本（${versionLetter(versions, leftId)} → ${versionLetter(versions, rightId)}）`
        }
        hintText={view === 'compare' && activeFamily !== 'image' ? '⌥↑ / ⌥↓ 跳转改动' : undefined}
        showAppendPrompt={view === 'compare' && versions.length < 5}
        onAppendVersion={() => openFilePicker('append-compare')}
        resolvedTheme={resolvedTheme}
        themePref={settings.theme}
        onCycleTheme={cycleTheme}
      />

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={settings}
        onSave={saveSettings}
      />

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
