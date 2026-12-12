'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { Settings } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { resolveTheme } from '@/components/display/themes';
import { defaultDefinition } from '@/components/display/themes/default';
import type { ThemeProps } from '@/components/display/themes';
import { resolveDisplayLocale, isRtlLocale } from '@/lib/display-locale';
import type { DisplayLocale } from '@/lib/display-locale';
import { useDisplayClock } from '@/hooks/display/use-display-clock';
import { siteReachable, useOfflineCache } from '@/hooks/display/use-offline-cache';
import Image from 'next/image';
import { asDisplayConfig, asRecord, asStringRecord } from '@/types/database';
import type { Screen, PrayerTimesMap, SlideItem } from '@/types/database';
import { getNextPrayer, prayerTimesMapToEntries } from '@/types/prayer';
import type { PrayerTimeEntry } from '@/types/prayer';
import { SCREEN_STORAGE_KEY } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';
import { useBlackout, useControlQr, useSlideshow } from './use-schedule';
import { startingPrayer } from '@/lib/display-schedule';
import { awaitingIqamah, withIqamah } from '@/lib/iqamah';
import type { ScreenPlace } from '@/lib/screen-place';
import {
  GAMES_IDLE_MS,
  TAP_MAX_MS,
  TAP_SLOP_PX,
  gamesAllowed,
  minutesUntil,
  nextTaps,
} from '@/lib/games/gestures';
import type { TapPoint } from '@/lib/games/gestures';
import { GamesBoundary } from './games/games-boundary';

const GAMES_BACKGROUND = '#050816';
/** Only TVs with games switched on ever download this. */
const loadGames = () => import('./games/games-layer');
const GamesLayer = dynamic(() => import('./games/games-layer'), {
  ssr: false,
  loading: () => <div className="absolute inset-0 z-60" style={{ background: GAMES_BACKGROUND }} />,
});

/**
 * hidden: the display alone. button: a small Settings button, shown while a
 * mouse is being moved on purpose. open: the settings popup, covering the
 * display, which only a click on that button or a key press brings up.
 */
type OverlayState = 'hidden' | 'button' | 'open';
/** How long each stays after the last real activity. */
const OVERLAY_BUTTON_HIDE_MS = 3_000;
const OVERLAY_OPEN_HIDE_MS = 15_000;
/** Pointer travel below this is wobble, not intent, and does not count. */
const OVERLAY_JITTER_PX = 6;
/** The mouse must keep moving this long before the button appears, so a bump
 *  or a pointer crossing the window shows nothing. */
const OVERLAY_INTENT_MS = 400;
/** A gap longer than this between movements starts the count again. */
const OVERLAY_PAUSE_MS = 250;
/** A finger held still this long on a touchscreen TV opens the popup. */
const OVERLAY_HOLD_MS = 1_000;
/** A finger that travels further than this is a swipe, not a hold. */
const OVERLAY_HOLD_SLOP_PX = 12;

/** Sits under the corner QR after each prayer. Short: it renders very small. */
const CONTROL_QR_CAPTION = 'Scan to manage';

/**
 * The only thing on screen while the congregation prays: the time, in white,
 * on black. Its own component so the once-a-second tick re-renders this leaf
 * and nothing else. Sized in vmin so it reads the same on a 32" set and a
 * 75" one, and it follows the screen's own clock settings (12/24h, seconds).
 */
function BlackoutClock({ locale }: { locale: DisplayLocale }) {
  const { timeStr } = useDisplayClock(locale);
  return (
    <div className="flex h-full w-full items-center justify-center">
      <span
        // The server rendered one second; the client hydrates on the next.
        suppressHydrationWarning
        className="font-light tabular-nums text-white"
        style={{ fontSize: 'clamp(48px, 18vmin, 280px)', letterSpacing: '-0.02em', lineHeight: 1 }}
      >
        {timeStr}
      </span>
    </div>
  );
}

function useViewportPortrait(): boolean {
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    const update = () => setPortrait(window.innerHeight > window.innerWidth);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return portrait;
}

interface PrayerNow {
  next: PrayerTimeEntry | null;
  /** The prayer that began moments ago, if any. */
  starting: PrayerTimeEntry | null;
  /** The prayer that has begun and whose congregation has yet to stand. */
  awaiting: PrayerTimeEntry | null;
  /** Whole minutes until the next prayer begins. */
  minutesToNext: number | null;
}

/**
 * The next prayer and the one just beginning, read off one clock every
 * second. A slower tick left the countdown aimed at the prayer that had just
 * begun, which wrapped it round to "23:59"; two separate timers would let the
 * two values disagree for a moment at the turn of the minute.
 */
function usePrayerNow(prayers: PrayerTimeEntry[]): PrayerNow {
  const [next, setNext] = useState<PrayerTimeEntry | null>(null);
  const [starting, setStarting] = useState<PrayerTimeEntry | null>(null);
  const [awaiting, setAwaiting] = useState<PrayerTimeEntry | null>(null);
  const [minutesToNext, setMinutesToNext] = useState<number | null>(null);
  useEffect(() => {
    const update = () => {
      const now = new Date();
      const nextPrayer = getNextPrayer(prayers, now);
      setNext(nextPrayer);
      setStarting(startingPrayer(prayers, now));
      setAwaiting(awaitingIqamah(prayers, now));
      setMinutesToNext(nextPrayer ? minutesUntil(nextPrayer.time, now) : null);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [prayers]);
  return { next, starting, awaiting, minutesToNext };
}

interface TvDisplayProps {
  screen: Screen;
  todayTimes: PrayerTimesMap;
  settingsUrl: string;
  /** Where the screen is, for a theme that draws it on the Earth. */
  place: ScreenPlace | null;
  /** Announcement media with any Google Slides deck already split into its slides. */
  slides?: SlideItem[];
  /**
   * Games on a triple tap, for a touchscreen TV. Off unless the TV's own
   * address asks for them (?games=1), so no other screen changes.
   */
  games?: boolean;
}

export function TvDisplay({ screen, todayTimes, settingsUrl, place, slides, games = false }: TvDisplayProps) {
  const router = useRouter();
  const isPortrait = useViewportPortrait();
  const [overlay, setOverlayState] = useState<OverlayState>('hidden');
  const overlayRef = useRef<OverlayState>('hidden');
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [gamesOpen, setGamesOpenState] = useState(false);
  const gamesOpenRef = useRef(false);
  const gamesAllowedRef = useRef(false);
  const gamesIdleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Live updates: saving on the phone broadcasts on screen:<id>. Refreshing
  // on every SUBSCRIBED also catches up after a websocket drop, when
  // broadcasts sent during the gap are lost.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`screen:${screen.id}`)
      .on('broadcast', { event: 'command' }, () => router.refresh());
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') router.refresh();
    });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [screen.id, router]);

  // Keep this page and its files on the device for when the internet drops.
  useOfflineCache();

  // Safety net if realtime is down entirely: refetch fast while waiting for
  // setup, slowly once configured. Offline, a refresh would fall back to a
  // full page load and land on Chrome's error page, so each one asks first
  // and an outage just skips its turn.
  useEffect(() => {
    const ms = screen.configured ? 15 * 60_000 : 8_000;
    const id = setInterval(async () => {
      if (await siteReachable()) router.refresh();
    }, ms);
    return () => clearInterval(id);
  }, [screen.configured, router]);

  // Refresh just past local midnight so the new day's times appear promptly
  // instead of waiting for the next poll. Re-arms after each day's data loads;
  // offline at midnight, the poll above brings the new day once it is back.
  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const id = setTimeout(async () => {
      if (await siteReachable()) router.refresh();
    }, nextMidnight.getTime() - now.getTime() + 5_000);
    return () => clearTimeout(id);
  }, [todayTimes, router]);

  // Remember this screen on the device, every load. A TV whose storage was
  // lost (a crash, a cleared profile) then finds its way back here from /s
  // after a reboot instead of waiting at the Start button.
  useEffect(() => {
    try {
      localStorage.setItem(SCREEN_STORAGE_KEY, screen.id);
    } catch {
      // storage unavailable — nothing to remember into
    }
  }, [screen.id]);

  // Daily hard reload to pick up app updates — only when reachable, so a
  // flaky connection never strands the kiosk on an error page.
  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const res = await fetch(window.location.href, { method: 'HEAD', cache: 'no-store' });
        if (res.ok) window.location.reload();
      } catch {
        // offline — keep showing what we have
      }
    }, 24 * 60 * 60_000);
    return () => clearInterval(id);
  }, []);

  // Sets the overlay and re-arms its timer, so each call counts as activity.
  const setOverlay = useCallback((next: OverlayState) => {
    overlayRef.current = next;
    setOverlayState(next);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (next === 'hidden') return;
    hideTimer.current = setTimeout(
      () => {
        overlayRef.current = 'hidden';
        setOverlayState('hidden');
      },
      next === 'open' ? OVERLAY_OPEN_HIDE_MS : OVERLAY_BUTTON_HIDE_MS
    );
  }, []);

  // A mouse moved on purpose brings up the Settings button; the popup itself
  // waits for a click on it. A pointer that only wobbles (a mouse on a
  // humming shelf, a sensitive air-mouse remote) or is bumped once is
  // ignored. A key press opens the popup directly, because a TV remote has no
  // pointer to click the button with. On a touchscreen TV a finger held still
  // for a second opens it; a tap or a swipe does nothing, so a phone showing
  // the display (which cannot scan its own screen) is never covered by a
  // stray touch.
  useEffect(() => {
    if (!screen.configured) return;
    let last: { x: number; y: number } | null = null;
    let startedAt = 0;
    let movedAt = 0;
    let hold: { pointerId: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
    const stay = () => setOverlay(overlayRef.current === 'open' ? 'open' : 'button');
    const cancelHold = () => {
      if (hold) clearTimeout(hold.timer);
      hold = null;
    };
    const onTouchMove = (e: PointerEvent) => {
      if (!hold || e.pointerId !== hold.pointerId) return;
      if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > OVERLAY_HOLD_SLOP_PX) cancelHold();
    };
    const onPointerMove = (e: PointerEvent) => {
      // A game is being played: no settings until it closes.
      if (gamesOpenRef.current) return;
      if (e.pointerType === 'touch') {
        onTouchMove(e);
        return;
      }
      if (!last) {
        last = { x: e.clientX, y: e.clientY };
        return;
      }
      if (Math.hypot(e.clientX - last.x, e.clientY - last.y) < OVERLAY_JITTER_PX) return;
      last = { x: e.clientX, y: e.clientY };
      if (e.timeStamp - movedAt > OVERLAY_PAUSE_MS) startedAt = e.timeStamp;
      movedAt = e.timeStamp;
      if (overlayRef.current !== 'hidden' || e.timeStamp - startedAt >= OVERLAY_INTENT_MS) stay();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (gamesOpenRef.current) {
        cancelHold();
        return;
      }
      if (e.pointerType !== 'touch') {
        stay();
        return;
      }
      cancelHold();
      // Touching the open popup counts as using it: keep it up.
      if (overlayRef.current === 'open') setOverlay('open');
      // A second finger makes it a pinch, not a hold.
      if (!e.isPrimary) return;
      hold = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        timer: setTimeout(() => {
          hold = null;
          setOverlay('open');
        }, OVERLAY_HOLD_MS),
      };
    };
    const onPointerEnd = (e: PointerEvent) => {
      if (hold && e.pointerId === hold.pointerId) cancelHold();
    };
    // A held finger would otherwise also raise the browser's own menu.
    const onContextMenu = (e: MouseEvent) => {
      if ((e as PointerEvent).pointerType === 'touch') e.preventDefault();
    };
    const onKeyDown = () => {
      if (!gamesOpenRef.current) setOverlay('open');
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      cancelHold();
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [screen.configured, setOverlay]);

  const startOver = () => {
    if (!confirm('Set up this TV as a new screen? Current settings stay reachable via their link.')) return;
    localStorage.removeItem(SCREEN_STORAGE_KEY);
    router.push('/s');
  };

  const fitConfig = useMemo(() => asDisplayConfig(screen.display_config), [screen.display_config]);
  const displayLocale = useMemo(
    () => ({
      ...resolveDisplayLocale(screen.locale, asStringRecord(screen.display_text)),
      use24Hour: fitConfig.use24Hour,
    }),
    [screen.locale, screen.display_text, fitConfig.use24Hour]
  );
  const prayers = useMemo(
    () => withIqamah(prayerTimesMapToEntries(todayTimes, displayLocale.prayerNames), fitConfig.iqamah),
    [todayTimes, displayLocale, fitConfig.iqamah]
  );
  const { next: nextPrayer, starting, awaiting, minutesToNext } = usePrayerNow(prayers);
  const blackout = useBlackout(prayers, fitConfig.blackout.enabled, fitConfig.blackout.minutes);

  // Games: a triple tap switches between them and the prayer times. They give
  // the screen back by themselves after a while without a touch, never open
  // in the last minutes before a prayer, and step aside the moment one nears.
  const allowGames = gamesAllowed({ minutesToNext, prayerUnderway: blackout || !!starting || !!awaiting });
  const showGames = games && gamesOpen && allowGames;
  useEffect(() => {
    gamesAllowedRef.current = allowGames;
  }, [allowGames]);

  // Opening (or any touch while open) re-arms the way back; closing clears it.
  const setGamesOpen = useCallback((open: boolean) => {
    gamesOpenRef.current = open;
    setGamesOpenState(open);
    if (gamesIdleTimer.current) clearTimeout(gamesIdleTimer.current);
    gamesIdleTimer.current = open
      ? setTimeout(() => {
          gamesOpenRef.current = false;
          gamesIdleTimer.current = null;
          setGamesOpenState(false);
        }, GAMES_IDLE_MS)
      : null;
  }, []);
  const closeGames = useCallback(() => setGamesOpen(false), [setGamesOpen]);

  useEffect(() => {
    if (!games || !screen.configured) return;
    // Fetch the games now, while online, so a triple tap works offline too.
    loadGames().catch(() => {});
    let taps: TapPoint[] = [];
    let down: { pointerId: number; x: number; y: number; t: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (gamesOpenRef.current) setGamesOpen(true);
      if (e.pointerType !== 'touch' || !e.isPrimary) return;
      down = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.pointerId) return;
      const start = down;
      down = null;
      // A hold or a swipe isn't a tap, and breaks any run of taps.
      if (e.timeStamp - start.t > TAP_MAX_MS || Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP_PX) {
        taps = [];
        return;
      }
      taps = nextTaps(taps, { x: start.x, y: start.y, t: start.t });
      if (taps.length < 3) return;
      taps = [];
      if (gamesOpenRef.current) {
        setGamesOpen(false);
      } else if (gamesAllowedRef.current) {
        setOverlay('hidden');
        setGamesOpen(true);
      }
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (down && e.pointerId === down.pointerId) down = null;
    };
    const onKeyDown = () => {
      if (gamesOpenRef.current) setGamesOpen(true);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      if (gamesIdleTimer.current) clearTimeout(gamesIdleTimer.current);
    };
  }, [games, screen.configured, setGamesOpen, setOverlay]);
  const controlQrVisible = useControlQr(prayers, fitConfig.controlQr.enabled);
  const { slide, onMediaEnd } = useSlideshow(
    slides ?? fitConfig.announcements.items,
    fitConfig.announcements.enabled,
    fitConfig.announcements.intervalMin,
    fitConfig.announcements.showSeconds
  );

  if (!screen.configured) {
    return (
      <div
        // Tells public/tv-sw.js this page is the display, safe to keep for offline.
        data-nn-tv="display"
        className="min-h-screen bg-background flex flex-col items-center justify-center gap-8 p-8 text-center"
      >
        <Logo size="lg" />
        <div className="max-w-xl">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground border-b border-border pb-2.5 mb-6">
            Step 2 of 2 &middot; On your phone
          </p>
          <h1 className="text-4xl sm:text-5xl tracking-[-0.015em] mb-4">Scan to set up this screen</h1>
          <p className="text-lg text-muted-foreground leading-relaxed">
            Open your phone camera and scan the code. Prayer times appear here the moment you save.
          </p>
        </div>
        <div className="bg-white p-6 rounded-md border border-border">
          <QRCodeSVG value={settingsUrl} size={280} level="M" />
        </div>
        <p className="text-sm text-muted-foreground font-mono">{settingsUrl}</p>
      </div>
    );
  }

  // An unknown saved theme must never blank the TV: fall back to the default.
  const themeDef = resolveTheme(screen.theme) ?? defaultDefinition;
  const ThemeComponent = themeDef.component;
  // Short form of the settings address for the overlay link — the QR carries
  // the full secret, the text only needs to be recognisable.
  const settingsDisplay = settingsUrl
    .replace(/^https?:\/\//, '')
    .replace(/(\/s\/[0-9a-f]{8})[0-9a-f-]+$/i, '$1…');
  const fit = fitConfig;
  const sideways = fit.rotation === 90 || fit.rotation === 270;
  // A physically rotated TV reports the opposite viewport orientation.
  const displayPortrait = sideways ? !isPortrait : isPortrait;
  const slideVisible = !!slide && !blackout && !starting;
  const splitActive = slideVisible && fit.announcements.layout === 'split';
  const themeProps: ThemeProps = {
    prayers,
    nextPrayer,
    startingPrayer: starting,
    iqamahPrayer: awaiting,
    config: { ...themeDef.defaultConfig, ...asRecord(screen.theme_config) },
    // Splitting halves the long axis, which flips the half's orientation.
    isPortrait: splitActive ? !displayPortrait : displayPortrait,
    locale: displayLocale,
    place,
  };

  const slideMedia =
    slide &&
    (slide.kind === 'google-slides' ? (
      // Google's own player, standing on one slide. It takes no input, so a
      // stray touch can't leave the deck on a different slide.
      <iframe
        key={slide.path}
        src={slide.url}
        title=""
        allow="autoplay"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, pointerEvents: 'none' }}
      />
    ) : slide.kind === 'video' ? (
      <video
        key={slide.path}
        src={slide.url}
        autoPlay
        muted
        playsInline
        onEnded={onMediaEnd}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
      />
    ) : (
      <Image src={slide.url} alt="" fill unoptimized className="object-contain" />
    ));

  // For 90/270 the sized container swaps dimensions and is rotated back into
  // place, so themes (and their container queries) see the upright geometry.
  const rotationStyle: CSSProperties =
    fit.rotation === 180
      ? { transform: 'rotate(180deg)' }
      : sideways
        ? {
            width: '100vh',
            height: '100vw',
            transformOrigin: 'top left',
            transform:
              fit.rotation === 90
                ? 'rotate(90deg) translateY(-100%)'
                : 'rotate(-90deg) translateX(-100%)',
          }
        : {};

  return (
    <div
      // Tells public/tv-sw.js this page is the display, safe to keep for offline.
      data-nn-tv="display"
      dir={isRtlLocale(displayLocale) ? 'rtl' : 'ltr'}
      // The page is lang="en"; the display's own language decides how text is
      // cased, so a Turkish screen shows İKİNDİ rather than İKINDI.
      lang={displayLocale.locale}
      // No text selection: on a touchscreen a held finger would select the
      // times instead of opening the popup.
      className={overlay === 'hidden' ? 'cursor-none select-none' : 'select-none'}
    >
      <div style={{ width: '100vw', height: '100vh', overflow: 'hidden', background: '#000' }}>
        {/* Zoom compensates TV overscan; margins fall in the cropped band. */}
        <div
          style={{
            width: '100%',
            height: '100%',
            ...(fit.zoom < 1 ? { transform: `scale(${fit.zoom})` } : {}),
          }}
        >
          <div
            style={{
              width: '100vw',
              height: '100vh',
              overflow: 'hidden',
              ...rotationStyle,
            }}
          >
            {/* Split view shares the screen between times and announcement.
                Taken out of the page while a game is open, so its clock and
                animations stop drawing underneath. */}
            <div
              style={{
                width: '100%',
                height: '100%',
                display: showGames ? 'none' : 'flex',
                flexDirection: displayPortrait ? 'column' : 'row',
              }}
            >
              {/* Themes size their text with container-query units, so they
                  need an explicitly sized container with containerType: size. */}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 0,
                  position: 'relative',
                  overflow: 'hidden',
                  containerType: 'size' as CSSProperties['containerType'],
                }}
              >
                <ThemeComponent {...themeProps} />
              </div>
              {splitActive && (
                <div style={{ flex: 1, position: 'relative', background: '#000' }}>
                  {slideMedia}
                </div>
              )}
            </div>

            {/* Full-screen announcement takeover. */}
            {slideVisible && !splitActive && !showGames && (
              <div className="absolute inset-0 z-40 bg-black">{slideMedia}</div>
            )}

            {/* Dark screen while the congregation prays: black, the time in
                white, and nothing else. It waits until the theme has shown
                the prayer starting, then stays dark for the minutes set.
                The clock stays mounted so it is still
                there while the layer fades out. */}
            <div
              aria-hidden
              data-blackout={blackout ? 'on' : 'off'}
              className="absolute inset-0 z-45 bg-black transition-opacity duration-[2500ms]"
              style={{ opacity: blackout ? 1 : 0, pointerEvents: 'none' }}
            >
              <BlackoutClock locale={displayLocale} />
            </div>

            {/* Control QR, for a while after each prayer. Sits above the
                blackout on purpose: a kiosk has nothing to wiggle, so this is
                the only way into the settings, and waiting for the screen to
                lift would hide it from the people standing in the room. */}
            <div
              dir="ltr"
              data-control-qr={controlQrVisible ? 'visible' : 'hidden'}
              className="absolute bottom-[3%] right-[3%] z-46 flex flex-col items-center rounded-[0.6vmin] bg-white shadow-lg transition-opacity duration-700"
              style={{
                // Sized against the viewport, not in pixels: a fixed 104px is
                // a postage stamp on a 4K wall panel and a blot on a small
                // one. vmin keeps it the same fraction of the screen either
                // way, and the clamp stops it vanishing or dominating at the
                // extremes.
                padding: 'clamp(4px, 0.7vmin, 12px)',
                gap: 'clamp(2px, 0.35vmin, 6px)',
                opacity: controlQrVisible ? 1 : 0,
                pointerEvents: controlQrVisible ? undefined : 'none',
              }}
            >
              <QRCodeSVG
                value={settingsUrl}
                size={256}
                level="M"
                style={{ width: 'clamp(56px, 8vmin, 150px)', height: 'auto' }}
              />
              <span
                className="font-medium tracking-wide text-neutral-500"
                style={{ fontSize: 'clamp(6px, 0.85vmin, 13px)' }}
              >
                {CONTROL_QR_CAPTION}
              </span>
            </div>

            {overlay === 'button' && (
              <Button
                dir="ltr"
                // Sized against the viewport so it is as easy to hit on a 4K
                // wall panel as on a laptop. The ring keeps it visible on a
                // dark theme.
                className="fixed z-50 bg-black/90 text-white shadow-2xl ring-2 ring-white/40 hover:bg-black"
                style={{
                  top: '3vmin',
                  right: '3vmin',
                  height: 'clamp(56px, 8vmin, 120px)',
                  padding: '0 clamp(24px, 3.5vmin, 56px)',
                  gap: 'clamp(10px, 1.4vmin, 22px)',
                  fontSize: 'clamp(20px, 3vmin, 44px)',
                }}
                onClick={() => setOverlay('open')}
              >
                <Settings style={{ width: '1.2em', height: '1.2em' }} />
                Settings
              </Button>
            )}

            {overlay === 'open' && (
              <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-8" dir="ltr">
                <div className="bg-background rounded-lg border border-border shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] p-8 flex flex-col items-center gap-5 max-w-sm text-center">
                  <h2 className="text-2xl">Screen settings</h2>
                  <div className="bg-white p-4 rounded-md border border-border">
                    <QRCodeSVG value={settingsUrl} size={180} level="M" />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Scan with your phone to change prayer times, language or
                    theme, or open the settings on this TV:
                  </p>
                  <a
                    href={settingsUrl}
                    className="text-sm font-mono text-primary underline underline-offset-4 rounded-sm px-1 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {settingsDisplay}
                  </a>
                  <div className="flex gap-3">
                    <Button variant="outline" onClick={() => setOverlay('hidden')}>Hide</Button>
                    <Button variant="ghost" className="text-destructive" onClick={startOver}>
                      New setup
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {showGames && (
              <GamesBoundary onError={closeGames}>
                <GamesLayer onExit={closeGames} />
              </GamesBoundary>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
