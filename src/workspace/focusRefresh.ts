// Coalesce the native and DOM focus events. A focus during a scan queues one fresh pass.
export function scheduleRefresh(
  check: (isCurrent: () => boolean) => Promise<boolean | void>,
  { onFocus = true, initial = true } = {},
) {
  let live = true, running = false, queued = false;
  let timer: ReturnType<typeof setTimeout>;
  const isCurrent = () => live;
  async function run(canRetry: boolean) {
    if (!live) return;
    running = true;
    try {
      const retry = await check(isCurrent);
      if (live && !queued && canRetry && retry) timer = setTimeout(() => void run(false), 650);
    } finally {
      running = false;
      if (live && queued) { queued = false; refresh(); }
    }
  }
  function refresh() {
    if (!live) return;
    clearTimeout(timer);
    if (running) queued = true;
    else timer = setTimeout(() => void run(onFocus), onFocus ? 120 : 0);
  }
  const subscription = onFocus && import('@tauri-apps/api/window')
    .then(({ getCurrentWindow }) => getCurrentWindow().onFocusChanged(e => { if (e.payload) refresh(); }))
    .catch(() => undefined);
  if (onFocus) window.addEventListener('focus', refresh);
  if (initial) refresh();
  return {
    refresh,
    stop() {
      live = false;
      clearTimeout(timer);
      if (onFocus) window.removeEventListener('focus', refresh);
      if (subscription) void subscription.then(stop => stop?.()).catch(() => {});
    },
  };
}
