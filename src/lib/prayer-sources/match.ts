import { hasAlAdhanOnlyConvention } from '@/lib/prayer-sources/aladhan';
import { VAKTIJA_EU_COUNTRIES } from '@/lib/prayer-sources/vaktija-eu';
import { SUNNI_CENTRET_PLACE } from '@/lib/prayer-sources/sunni-centret';

export type WizardSource = 'vaktija_ba' | 'vaktija_eu' | 'islamiska_forbundet' | 'sunni_centret' | 'aladhan' | 'adhan';

export interface GeoPlace {
  name: string;
  region: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  /** IANA zone from the geocoder; absent for a GPS fix, where the browser's zone is right. */
  timezone?: string;
}

/** Human label for a saved source, shown on the Prayer times tab. */
export function sourceLabel(source: string, config: Record<string, unknown>): string {
  const name = typeof config.locationName === 'string' ? config.locationName : '';
  switch (source) {
    case 'vaktija_ba': return `Vaktija.ba · ${name}`;
    case 'vaktija_eu': return `Vaktija.eu · ${name}`;
    case 'islamiska_forbundet': return `Islamiska Förbundet · ${typeof config.city === 'string' ? config.city : ''}`;
    case 'sunni_centret': return `Sunni Centret · ${SUNNI_CENTRET_PLACE.name}`;
    case 'aladhan': return `AlAdhan · ${name}`;
    case 'adhan': return `Automatic calculation · ${name}`;
    case 'calendar': return 'Your calendar file';
    default: return 'Manual times';
  }
}

export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// Geocoders return English exonyms while the source lists use local names.
// A Map, not an object literal: a city query may name an Object.prototype member.
const EXONYMS = new Map<string, string>([
  ['gothenburg', 'goteborg'],
  ['vienna', 'wien'],
  ['munich', 'munchen'],
  ['cologne', 'koln'],
  ['copenhagen', 'kopenhagen'],
  ['prague', 'praha'],
  ['warsaw', 'warszawa'],
  ['belgrade', 'beograd'],
  ['the hague', 'den haag'],
]);

export function bestMatch<T>(items: T[], getName: (item: T) => string, city: string): T | null {
  const raw = normalize(city);
  if (!raw) return null;
  const local = EXONYMS.get(raw);
  const targets = local ? [local, raw] : [raw];
  let partial: T | null = null;
  for (const item of items) {
    const n = normalize(getName(item));
    for (const target of targets) {
      if (n === target) return item;
      if (!partial && (n.startsWith(target) || target.startsWith(n))) partial = item;
    }
  }
  return partial;
}

/**
 * The geocoder, asked in English, does not know "Göteborg" at all and takes
 * "Wien" for a hamlet: a city typed by its local name is asked for in English.
 */
function englishName(query: string): string {
  const typed = normalize(query);
  for (const [english, local] of EXONYMS) {
    if (local === typed) return english;
  }
  return query;
}

export async function searchCity(query: string): Promise<GeoPlace[]> {
  const res = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(englishName(query))}&count=15&language=en&format=json`
  );
  if (!res.ok) throw new Error('Geocoding failed');
  interface OpenMeteoResult {
    name: string;
    country_code?: string;
    country?: string;
    admin1?: string;
    latitude: number;
    longitude: number;
    timezone?: string;
    /** GeoNames feature code: PPL* for towns and cities, others for gardens, peaks, farms… */
    feature_code?: string;
  }
  const data: { results?: OpenMeteoResult[] } = await res.json();
  // Only places people live: a screen is in a town, not on a mountain.
  const places = (data.results ?? []).filter((r) => !r.feature_code || r.feature_code.startsWith('PPL'));
  return places.slice(0, 6).map((r) => ({
    name: r.name,
    region: [r.admin1, r.country].filter(Boolean).join(', '),
    countryCode: (r.country_code ?? '').toUpperCase(),
    latitude: r.latitude,
    longitude: r.longitude,
    ...(r.timezone ? { timezone: r.timezone } : {}),
  }));
}


/** Within about 30 km of the mosque, where its times are the local ones. */
function nearSunniCentret(place: GeoPlace): boolean {
  const rad = Math.PI / 180;
  const dLat = (place.latitude - SUNNI_CENTRET_PLACE.latitude) * rad;
  const dLon = (place.longitude - SUNNI_CENTRET_PLACE.longitude) * rad * Math.cos(SUNNI_CENTRET_PLACE.latitude * rad);
  return Math.hypot(dLat, dLon) * 6371 <= 30;
}

export function rankSources(place: GeoPlace): WizardSource[] {
  const inVaktijaEu = VAKTIJA_EU_COUNTRIES.some((c) => c.code === place.countryCode);
  // Local calculation needs no network; AlAdhan wins only where it knows a
  // national convention the local library cannot compute.
  const calculated: WizardSource[] = hasAlAdhanOnlyConvention(place.countryCode)
    ? ['aladhan', 'adhan']
    : ['adhan', 'aladhan'];
  if (place.countryCode === 'BA') return ['vaktija_ba', ...calculated];
  if (place.countryCode === 'SE') {
    // Sunni Centret is one mosque's timetable for Göteborg: offered in Sweden
    // only, next to the national one in its own city and behind the rest elsewhere.
    const national: WizardSource[] = inVaktijaEu ? ['islamiska_forbundet', 'vaktija_eu'] : ['islamiska_forbundet'];
    return nearSunniCentret(place)
      ? ['islamiska_forbundet', 'sunni_centret', ...national.slice(1), ...calculated]
      : [...national, 'sunni_centret', ...calculated];
  }
  if (inVaktijaEu) return ['vaktija_eu', ...calculated];
  return calculated;
}

// Hanafi asr is the published norm in South Asia; elsewhere the earlier asr is.
const HANAFI_COUNTRIES = new Set(['PK', 'IN', 'BD', 'AF']);

export function defaultMadhab(countryCode: string): 'shafi' | 'hanafi' {
  return HANAFI_COUNTRIES.has(countryCode) ? 'hanafi' : 'shafi';
}


interface ReverseGeocode {
  city?: string;
  locality?: string;
  countryName?: string;
  countryCode?: string;
}

/** Resolve the browser's location to a place, via GPS + reverse geocoding. */
export function locateMe(): Promise<GeoPlace> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('unsupported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`
          );
          const data: ReverseGeocode = await res.json();
          resolve({
            name: data.city || data.locality || 'Your location',
            region: data.countryName ?? '',
            countryCode: (data.countryCode ?? '').toUpperCase(),
            latitude,
            longitude,
          });
        } catch (err) {
          reject(err instanceof Error ? err : new Error('reverse geocoding failed'));
        }
      },
      () => reject(new Error('denied')),
      { timeout: 10_000 }
    );
  });
}
