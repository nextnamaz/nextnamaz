import { resolveTodayTimes } from '@/lib/prayer-times';
import { getScreen } from '@/lib/screens';

interface TimesRouteContext {
  params: Promise<{ id: string }>;
}

// Never cached on the way: the answer follows the screen's settings, and the id
// in the URL is its only password, so it is kept out of indexes and referrers too.
const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
};

/**
 * Today's times for one screen as JSON, the same ones its TV shows: the
 * source's times with the mosque's fixed times laid over them. Desktop
 * clients read this (the NextNamaz GNOME extension shows them in the top
 * bar). As for /tv/<id>, holding the screen's id is the only credential.
 */
export async function GET(_request: Request, { params }: TimesRouteContext): Promise<Response> {
  const { id } = await params;
  const screen = await getScreen(id);
  if (!screen) {
    return Response.json({ error: 'No such screen' }, { status: 404, headers: HEADERS });
  }
  return Response.json({ times: await resolveTodayTimes(screen) }, { headers: HEADERS });
}
