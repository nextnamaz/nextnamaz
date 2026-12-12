import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { getScreen } from '@/lib/screens';
import { resolveTodayTimes } from '@/lib/prayer-times';
import { resolveScreenPlace } from '@/lib/screen-place';
import { TvDisplay } from '@/components/display/tv-display';
import { NOINDEX_METADATA } from '@/lib/site';
import { touchLastSeen } from '@/lib/stats';
import { expandDecks } from '@/lib/google-slides';
import { asDisplayConfig } from '@/types/database';

export const dynamic = 'force-dynamic';

// Same id as the settings URL, so the same rule applies.
export const metadata: Metadata = {
  title: 'Prayer times',
  ...NOINDEX_METADATA,
};

interface TvPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function TvPage({ params, searchParams }: TvPageProps) {
  const { id } = await params;
  // A touchscreen TV opts into its triple-tap games in its own address.
  const games = (await searchParams).games === '1';
  const screen = await getScreen(id);
  // Unknown id (e.g. deleted screen) → back to setup, which clears the
  // stale id from localStorage and offers a fresh start.
  if (!screen) redirect('/s?stale=1');
  // For the owner's count of screens on air; after the response, so the TV never waits on it.
  after(() => touchLastSeen(screen.id));

  // Only the Globe theme draws the screen's place, so only it pays for the lookup.
  const announcements = asDisplayConfig(screen.display_config).announcements;
  const [todayTimes, place, slides] = await Promise.all([
    resolveTodayTimes(screen),
    screen.theme === 'globe' ? resolveScreenPlace(screen) : null,
    // A Google Slides deck becomes one item per slide, read fresh from Google.
    announcements.enabled ? expandDecks(announcements.items) : [],
  ]);
  const hdrs = await headers();
  const host = hdrs.get('x-forwarded-host') ?? hdrs.get('host') ?? 'localhost:3000';
  const proto = hdrs.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return (
    <TvDisplay
      screen={screen}
      todayTimes={todayTimes}
      place={place}
      slides={slides}
      games={games}
      settingsUrl={`${proto}://${host}/s/${screen.id}`}
    />
  );
}
