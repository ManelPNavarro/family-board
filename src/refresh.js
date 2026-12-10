// Coalesce the resume events browsers can emit together when a page becomes active.
export function watchRefresh(refresh, interval, initialDelay = 0) {
  let lastRun = -Infinity;
  const run = () => {
    const now = performance.now();
    if (document.visibilityState === 'hidden' || now - lastRun < 2_000) return;
    lastRun = now;
    void refresh();
  };
  const onPageShow = (event) => {
    if (event.persisted) run();
  };

  const initial = initialDelay ? window.setTimeout(run, initialDelay) : undefined;
  if (!initialDelay) run();
  const timer = window.setInterval(run, interval);
  document.addEventListener('visibilitychange', run);
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('online', run);
  return () => {
    window.clearTimeout(initial);
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', run);
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('online', run);
  };
}
