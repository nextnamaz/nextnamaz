// Keeps a TV's display on screen while the internet is down.
//
// The TV page (/tv/<id>) registers this worker with scope /tv/, so it never
// sees the rest of the site. It keeps a copy of the page and the files it
// needs, and answers from that copy when the network cannot:
//
//   - The TV page: network first. An answer is stored only when it holds the
//     display itself (PAGE_MARKER), never the "Reconnecting…" error view or
//     a redirect (a deleted screen goes back to /s, untouched). When the
//     network fails, is slow, or the server errors, the stored copy is
//     served instead of Chrome's offline page.
//   - Next.js build files (/_next/static/): named by their content, so they
//     never change. Served from the cache once stored.
//   - The site's own images and fonts: from the cache, refreshed behind it.
//
// Everything else (data requests, realtime, other sites) goes to the network
// untouched. With no stored copy yet, the page behaves exactly as before.
//
// To retire this worker, replace this file with one that unregisters itself
// and empties its caches, as display-sw.js does for the old app's worker.

const VERSION = 1;
const PAGES = `nn-tv-pages-v${VERSION}`;
const ASSETS = `nn-tv-assets-v${VERSION}`;

/** Past this the stored page is shown, while the network answer keeps loading into the cache. */
const PAGE_TIMEOUT_MS = 8_000;
/** Bounds the asset cache across deploys; the least recently used go first. */
const MAX_ASSETS = 400;

const TV_PAGE = /^\/tv\/[0-9a-f-]+\/?$/i;
/** Rendered by TvDisplay (src/components/display/tv-display.tsx) and nothing else. */
const PAGE_MARKER = 'data-nn-tv="display"';
const SITE_FILE = /\.(?:png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|otf)$/i;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const current = new Set([PAGES, ASSETS]);
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith('nn-tv-') && !current.has(key)).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && TV_PAGE.test(url.pathname)) {
    // Split the answer in the same step it arrives: one copy for the screen,
    // one for the cache, before either starts reading the body.
    const network = fetch(request).then((response) => ({ response, copy: response.clone() }));
    // Keep storing the fresh copy even when the stored one answered first.
    event.waitUntil(storePage(url, network));
    event.respondWith(answerPage(url, network));
    return;
  }
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(fromCache(event, request, false));
    return;
  }
  if (!url.pathname.startsWith('/api/') && SITE_FILE.test(url.pathname)) {
    event.respondWith(fromCache(event, request, true));
  }
});

/** One stored copy per screen, whatever query the address carried. */
function pageKey(url) {
  return `${url.origin}${url.pathname.replace(/\/$/, '')}`;
}

async function storePage(url, network) {
  try {
    const { response, copy } = await network;
    if (!response.ok || response.type !== 'basic') return;
    const html = await copy.text();
    if (!html.includes(PAGE_MARKER)) return;
    // Keep the page's own headers (no-referrer, noindex), less the ones that
    // described the compressed transfer rather than this text.
    const headers = new Headers(response.headers);
    for (const name of ['content-encoding', 'content-length', 'transfer-encoding']) headers.delete(name);
    const cache = await caches.open(PAGES);
    await cache.put(pageKey(url), new Response(html, { status: 200, headers }));
  } catch {
    // offline or cut off mid-page: keep the copy already stored
  }
}

async function answerPage(url, network) {
  const cache = await caches.open(PAGES);
  const stored = await cache.match(pageKey(url), { ignoreVary: true });
  // Never visited before: nothing to fall back on, so the network decides, as it always did.
  if (!stored) return network.then(({ response }) => response);
  try {
    const { response } = await withTimeout(network, PAGE_TIMEOUT_MS);
    // A server error must not blank the TV either.
    return response.status >= 500 ? stored : response;
  } catch {
    return stored;
  }
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Cache first. `refresh` also fetches a new copy behind the stored one, for
 * files whose name does not change when their content does.
 */
async function fromCache(event, request, refresh) {
  const cache = await caches.open(ASSETS);
  const stored = await cache.match(request);
  if (!stored) return store(cache, request);
  // Re-adding moves the entry to the back of the eviction queue.
  event.waitUntil(refresh ? store(cache, request).catch(() => undefined) : touch(cache, request, stored.clone()));
  return stored;
}

async function store(cache, request) {
  const response = await fetch(request);
  if (response.ok && response.type === 'basic' && response.status === 200) {
    await cache.put(request, response.clone());
    await trim(cache);
  }
  return response;
}

async function touch(cache, request, response) {
  await cache.delete(request);
  await cache.put(request, response);
}

/** Cache.keys() lists entries in the order they were added: drop the oldest. */
async function trim(cache) {
  const keys = await cache.keys();
  const excess = keys.length - MAX_ASSETS;
  for (let i = 0; i < excess; i++) await cache.delete(keys[i]);
}
