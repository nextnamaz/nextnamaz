import { useEffect } from 'react';

/** The worker that keeps the TV page and its files for when the internet is down. */
const WORKER_URL = '/tv-sw.js';

/**
 * Registers public/tv-sw.js for the TV pages, so a TV whose internet drops,
 * or that reboots while it is down, shows its last good page instead of
 * Chrome's offline screen. Production only: in development it would serve
 * stale build files over the ones being edited.
 */
export function useOfflineCache(): void {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register(WORKER_URL, { scope: '/tv/' }).catch(() => {
      // Not allowed here (a private window, an old browser): the page works online as before.
    });
  }, []);
}

/**
 * True when the site answers. A Next.js refresh that cannot reach the server
 * falls back to loading the whole page again, which offline means Chrome's
 * error page (or, with the worker, a reload of the stored copy for nothing),
 * so timed refreshes ask first and wait for the next turn when it is down.
 * Asks for a small static file: cheap, and it never touches the database.
 */
export async function siteReachable(): Promise<boolean> {
  try {
    const res = await fetch(WORKER_URL, { method: 'HEAD', cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}
