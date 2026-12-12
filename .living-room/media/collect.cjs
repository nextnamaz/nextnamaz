#!/usr/bin/env node
/*
 * Lists every recording, sound and data file the Pi-local apps can fetch from
 * the internet, so media/sync.sh can keep a copy on the Pi.
 *
 *   node pi-local/media/collect.cjs            writes pi-local/media/urls.txt
 *   node pi-local/media/collect.cjs --check    the same, and exits 1 if an app
 *                                              builds addresses this file has
 *                                              no rule for
 *   node pi-local/media/collect.cjs --verbose  also lists the declarations
 *                                              that could not run outside a
 *                                              browser (harmless unless a
 *                                              table a rule needs is among them)
 *
 * How: each file in nn-local/ (and nn-local/apps/) is parsed, and the
 * declarations at the top of its IIFE (the data tables, the address bases,
 * the small helpers) are run in a sandbox with the browser stubbed out.
 *   1. Every full http(s) address found anywhere in those values is listed
 *      (fixed clips, the ezan, the tesbihat's steps, ...).
 *   2. Where an app builds addresses inside its UI code (an ayah number per
 *      verse, a voice per letter), a rule below rebuilds them from the app's
 *      own tables, the way the app does.
 * An app that has an address template but no rule is reported as UNHANDLED.
 *
 * Output, one per line: key <TAB> url <TAB> files. The key is what games.js
 * looks up: host + decoded pathname, no query, no hash.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');

const HERE = __dirname;
const NN = path.resolve(HERE, '../nn-local');
const PHONE = path.resolve(HERE, '../phone');
const OUT = path.join(HERE, 'urls.txt');

// Never copied: live video, text-to-speech, and files another builder owns.
const ONLINE_ONLY = [
  { host: /(^|\.)youtube-nocookie\.com$|(^|\.)youtube\.com$/, why: 'YouTube player (videos, islamkids, haramain): needs the internet' },
  { host: /(^|\.)ytimg\.com$/, why: 'YouTube thumbnails and the "is YouTube reachable" probe' },
  { host: /(^|\.)hisnmuslim\.com$/, why: 'Hisn al-Muslim: not copied (duas.js ships its own clips in nn-local/media/duas/)' },
  { host: /(^|\.)elevenlabs\.io$/, why: 'phone/server.py text-to-speech: made on demand' },
  { host: /^commons\.wikimedia\.org$/, why: 'Commons description pages (credits in comments), never fetched' },
];
const onlineOnly = (host) => ONLINE_ONLY.find((o) => o.host.test(host));

const pad3 = (n) => String(n).padStart(3, '0');
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const need = (c, name, file) => {
  if (c[name] === undefined) throw new Error(`${file}: ${name} is missing (did the app change?)`);
  return c[name];
};

// Addresses an app builds in its UI code, rebuilt from its own tables.
const RULES = {
  'reminder.js': (c, f) =>
    need(c, 'AYAT', f).flatMap((it) => range(it.from, it.to).map((a) => `${need(c, 'AUDIO', f)}${pad3(it.surah)}${pad3(a)}.mp3`)),
  'apps/names.js': (c, f) =>
    Object.values(need(c, 'RECITED', f)).map(([s, a]) => `${need(c, 'AUDIO', f)}${pad3(s)}${pad3(a)}.mp3`),
  'apps/alif.js': (c, f) => need(c, 'LETTERS', f).map((_, i) => need(c, 'voiceUrl', f)(i)),
  // partsOf(d, true): the online source of each dua. The clips duas.js keeps
  // in media/duas/ are its own (shipped with the app), not listed here.
  'apps/duas.js': (c, f) =>
    need(c, 'DUAS', f)
      .filter((d) => d.audio)
      .flatMap((d) => need(c, 'partsOf', f)(d, true).map((p) => p.url)),
  'apps/quran.js': (c, f) => {
    const surahs = need(c, 'SURAHS', f);
    const voices = Object.values(need(c, 'VOICES', f));
    // audioUrl(s, a) = AUDIO + voice dir + sssaaa.mp3, for every voice; the
    // bismillah (page 0) is 001001, which Al-Fatiha already has.
    const audio = surahs.flatMap(([n, , , ayat]) =>
      voices.flatMap((v) => range(1, ayat).map((a) => `${need(c, 'AUDIO', f)}${v.dir}/${pad3(n)}${pad3(a)}.mp3`))
    );
    // fetchSurah(n): the text of a surah in every edition, one request.
    const text = surahs.map(([n]) => `${need(c, 'API', f)}${n}/editions/${need(c, 'EDITIONS', f).join(',')}`);
    return [...text, ...audio];
  },
};

// ---------------------------------------------------------------- sandbox --

/** Anything a browser would have: every property, call and `new` gives itself. */
const STUB = new Proxy(function stub() {}, {
  get(_t, k) {
    if (k === Symbol.toPrimitive) return () => '';
    if (k === Symbol.iterator) return function* none() {};
    if (k === 'then') return undefined;
    return STUB;
  },
  apply: () => STUB,
  construct: () => STUB,
  set: () => true,
  has: () => true,
});

const BROWSER = [
  'window', 'self', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'history', 'screen',
  'performance', 'Audio', 'AudioContext', 'webkitAudioContext', 'OfflineAudioContext', 'Image', 'HTMLElement',
  'HTMLMediaElement', 'HTMLCanvasElement', 'Element', 'Node', 'Event', 'CustomEvent', 'CSS', 'Path2D', 'DOMMatrix',
  'matchMedia', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback',
  'addEventListener', 'removeEventListener', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker',
  'ResizeObserver', 'MutationObserver', 'IntersectionObserver', 'AbortController', 'BroadcastChannel', 'indexedDB',
  'caches', 'crypto', 'speechSynthesis', 'SpeechSynthesisUtterance', 'devicePixelRatio', 'innerWidth', 'innerHeight',
  'alert', 'confirm', 'prompt', 'open', 'close', 'scrollTo', 'getSelection', 'FontFace', 'Blob', 'FileReader',
  'createImageBitmap', 'OffscreenCanvas', 'ImageData', 'Notification', 'PointerEvent', 'KeyboardEvent', 'TouchEvent',
];

/** The statements of the file's top-level IIFE (or of the file, if none). */
function topLevel(ast) {
  for (const st of ast.body) {
    const e = st.type === 'ExpressionStatement' ? st.expression : null;
    const fn = e && e.type === 'CallExpression' ? e.callee : null;
    if (fn && (fn.type === 'ArrowFunctionExpression' || fn.type === 'FunctionExpression') && fn.body.type === 'BlockStatement') {
      return fn.body.body;
    }
  }
  return ast.body;
}

/** Runs the declarations at the top of a file; returns them by name. */
function evaluate(file, src) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true });
  const body = topLevel(ast);
  const parts = [];
  const names = [];
  for (const st of body) {
    if (st.type === 'FunctionDeclaration') {
      parts.unshift(src.slice(st.start, st.end)); // hoisted, as in the app
      names.push(st.id.name);
    } else if (st.type === 'VariableDeclaration') {
      for (const d of st.declarations) {
        parts.push(`try { var ${src.slice(d.start, d.end)}; } catch (e) { __failed.push(${JSON.stringify(src.slice(d.id.start, d.id.end))} + ': ' + e.message); }`);
        if (d.id.type === 'Identifier') names.push(d.id.name);
      }
    }
  }
  const ctx = {
    __failed: [],
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
  };
  for (const g of BROWSER) ctx[g] = STUB;
  ctx.setTimeout = ctx.setInterval = () => 0;
  ctx.clearTimeout = ctx.clearInterval = () => {};
  vm.createContext(ctx);
  vm.runInContext(parts.join('\n'), ctx, { filename: file, timeout: 5000 });
  const scope = {};
  for (const n of names) scope[n] = ctx[n];
  return { ast, scope, failed: ctx.__failed };
}

/** Every full http(s) address inside a value. */
function urlsIn(value) {
  const out = new Set();
  const seen = new WeakSet();
  const walk = (v) => {
    if (typeof v === 'string') {
      if (/^https?:\/\/[^\s/]+\/\S*[^/]$/i.test(v)) out.add(v);
      return;
    }
    if (!v || typeof v !== 'object' || v === STUB || seen.has(v)) return;
    seen.add(v);
    if (v instanceof Map) v.forEach((x, k) => (walk(k), walk(x)));
    else if (v instanceof Set) v.forEach(walk);
    else for (const k of Object.keys(v)) walk(v[k]);
  };
  walk(value);
  return out;
}

/** The http(s) literals and template starts written in the code (not comments). */
function literalsIn(ast) {
  const found = [];
  const visit = (n) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'Literal' && typeof n.value === 'string' && /^https?:\/\//i.test(n.value)) {
      found.push({ text: n.value, template: false });
    } else if (n.type === 'TemplateLiteral') {
      const head = n.quasis[0].value.cooked || '';
      if (/^https?:\/\//i.test(head)) found.push({ text: head, template: n.expressions.length > 0 });
    }
    for (const k of Object.keys(n)) {
      const v = n[k];
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v.type === 'string') visit(v);
    }
  };
  visit(ast);
  return found;
}

const hostOf = (u) => {
  try {
    return new URL(u).host;
  } catch {
    return '';
  }
};
/** What games.js looks up: host + decoded pathname. */
const keyOf = (u) => {
  const x = new URL(u);
  return x.host + decodeURIComponent(x.pathname);
};

// -------------------------------------------------------------------- run --

const files = [
  ...fs.readdirSync(NN).filter((f) => f.endsWith('.js')),
  ...fs.readdirSync(path.join(NN, 'apps')).filter((f) => f.endsWith('.js')).map((f) => `apps/${f}`),
].sort();

const byKey = new Map(); // key -> { url, files: Set }
const offline = new Map(); // host -> Set(files)
const problems = [];

for (const file of files) {
  const src = fs.readFileSync(path.join(NN, file), 'utf8');
  let ev;
  try {
    ev = evaluate(file, src);
  } catch (e) {
    problems.push(`${file}: could not be read (${e.message})`);
    continue;
  }
  if (process.argv.includes('--verbose') && ev.failed.length) console.log(`(${file}: skipped ${ev.failed.join('; ')})`);
  const urls = urlsIn(ev.scope);
  if (RULES[file]) {
    try {
      for (const u of RULES[file](ev.scope, file)) urls.add(u);
    } catch (e) {
      problems.push(`${file}: ${e.message}${ev.failed.length ? ` [${ev.failed.join('; ')}]` : ''}`);
    }
  }
  // Templates and bases need a rule; a host we don't copy needs nothing.
  for (const lit of literalsIn(ev.ast)) {
    const host = hostOf(lit.text);
    if (!host || host === 'www.w3.org') continue;
    if (onlineOnly(host)) {
      if (!offline.has(host)) offline.set(host, new Set());
      offline.get(host).add(file);
      continue;
    }
    const isBase = lit.template || lit.text.endsWith('/');
    if (isBase && !RULES[file]) {
      const covered = [...urls].some((u) => u.startsWith(lit.text));
      if (!covered) problems.push(`UNHANDLED ${file}: builds addresses from ${lit.text} -- add a rule to collect.cjs`);
    }
  }
  for (const u of urls) {
    if (typeof u !== 'string' || !/^https?:\/\//i.test(u)) {
      problems.push(`${file}: a rule gave "${u}", not a web address`);
      continue;
    }
    const host = hostOf(u);
    if (onlineOnly(host)) {
      if (!offline.has(host)) offline.set(host, new Set());
      offline.get(host).add(file);
      continue;
    }
    const key = keyOf(u);
    if (!byKey.has(key)) byKey.set(key, { url: u, files: new Set() });
    byKey.get(key).files.add(file);
  }
}

// The phone helper (Python) only talks to services made on demand.
for (const f of fs.existsSync(PHONE) ? fs.readdirSync(PHONE).filter((x) => /\.(py|html|js)$/.test(x)) : []) {
  const text = fs.readFileSync(path.join(PHONE, f), 'utf8');
  for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    const host = m[1].toLowerCase();
    if (host === 'www.w3.org') continue;
    if (onlineOnly(host)) {
      if (!offline.has(host)) offline.set(host, new Set());
      offline.get(host).add(`phone/${f}`);
    } else problems.push(`UNHANDLED phone/${f}: talks to ${host}`);
  }
}

// games.js loads these when asked; they may not exist yet.
const games = fs.readFileSync(path.join(NN, 'games.js'), 'utf8');
for (const m of games.matchAll(/loadScript\('([\w.-]+\.js)'/g)) {
  if (!fs.existsSync(path.join(NN, m[1]))) problems.push(`NOTE games.js loads ${m[1]}, which isn't in nn-local yet: re-run when it is`);
}

const keys = [...byKey.keys()].sort();
const perHost = new Map();
for (const k of keys) perHost.set(k.split('/')[0], (perHost.get(k.split('/')[0]) || 0) + 1);

const lines = [
  '# Every file the Pi-local apps fetch from the internet, for media/sync.sh.',
  '# Made by: node pi-local/media/collect.cjs (do not edit by hand).',
  '# key<TAB>url<TAB>files. key = host + decoded pathname (what games.js looks up).',
  ...[...perHost].map(([h, n]) => `#   ${h}: ${n} files`),
  ...keys.map((k) => `${k}\t${byKey.get(k).url}\t${[...byKey.get(k).files].join(',')}`),
  '#',
  '# Online only (not copied):',
  ...[...offline].sort().map(([h, fs2]) => `#   ${h}: ${onlineOnly(h).why} [${[...fs2].sort().join(', ')}]`),
];
fs.writeFileSync(OUT, `${lines.join('\n')}\n`);

console.log(`${keys.length} files -> ${path.relative(process.cwd(), OUT) || OUT}`);
for (const [h, n] of perHost) console.log(`  ${h}: ${n}`);
console.log('online only:');
for (const [h, fs2] of [...offline].sort()) console.log(`  ${h} (${[...fs2].sort().join(', ')})`);
if (problems.length) {
  console.log('notes:');
  for (const p of problems) console.log(`  ${p}`);
}
if (process.argv.includes('--check') && problems.some((p) => !p.startsWith('NOTE'))) process.exit(1);
