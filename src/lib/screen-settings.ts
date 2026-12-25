import { z } from 'zod';

import { prayerTimesSchema } from '@/lib/validations';
import { TIME_24H } from '@/lib/display-schedule';
import { FIXABLE_PRAYERS } from '@/lib/fixed-times';
import { MAX_IQAMAH_MINUTES } from '@/lib/iqamah';
import { LANGUAGES } from '@/lib/locale/presets';
import { ALADHAN_METHODS } from '@/lib/prayer-sources/aladhan';
import { MAX_CALENDAR_DAYS } from '@/lib/prayer-sources/calendar';
import type { PrayerSourceConfig } from '@/types/prayer-config';

// --- Prayer source validation (schema picked by source type) ---

const adhanConfigSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  method: z.enum([
    'MuslimWorldLeague', 'Egyptian', 'Karachi', 'UmmAlQura', 'Dubai', 'Qatar',
    'Kuwait', 'MoonsightingCommittee', 'Singapore', 'Turkey', 'Tehran', 'NorthAmerica',
  ]),
  madhab: z.enum(['shafi', 'hanafi']),
  timezone: z.string().max(64),
  locationName: z.string().max(100),
});

// AlAdhan answers an unknown method id with ISNA times instead of an error, so
// only ids we list may reach it.
const aladhanConfigSchema = adhanConfigSchema.extend({
  method: z.number().int().refine((id) => ALADHAN_METHODS.some((m) => m.id === id)),
});

const sourceConfigSchemas = {
  manual: z.object({}),
  adhan: adhanConfigSchema,
  aladhan: aladhanConfigSchema,
  vaktija_ba: z.object({
    locationId: z.number().int().min(0).max(1000),
    locationName: z.string().max(100),
  }),
  vaktija_eu: z.object({
    countryCode: z.string().max(2),
    locationSlug: z.string().regex(/^[a-z0-9-]+$/).max(100),
    locationName: z.string().max(100),
  }),
  islamiska_forbundet: z.object({
    city: z.string().regex(/^[A-Za-zÀ-ž .'-]+$/).max(60),
  }),
  sunni_centret: z.object({}),
  calendar: z.object({
    timezone: z.string().regex(/^[A-Za-z0-9_+\/-]+$/).max(64),
    days: z
      .record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.array(z.string().regex(TIME_24H)).length(6))
      .refine((days) => Object.keys(days).length <= MAX_CALENDAR_DAYS, 'Calendar is too long'),
  }),
} as const;

const prayerSourceSchema = z.enum(['manual', 'adhan', 'aladhan', 'vaktija_ba', 'vaktija_eu', 'islamiska_forbundet', 'sunni_centret', 'calendar']);
export type PrayerSourceInput = z.infer<typeof prayerSourceSchema>;

export function parseSourceConfig(source: PrayerSourceInput, config: unknown): PrayerSourceConfig | null {
  const parsed = sourceConfigSchemas[source].safeParse(config);
  return parsed.success ? (parsed.data as PrayerSourceConfig) : null;
}

// Theme ids duplicated from THEME_REGISTRY so the server action bundle
// doesn't pull in the display components.
export const screenSettingsSchema = z.object({
  prayer_times: prayerTimesSchema,
  locale: z.string().refine((l) => LANGUAGES.some((x) => x.code === l)),
  display_text: z.record(z.string(), z.string().max(100)),
  prayer_source: prayerSourceSchema,
  prayer_source_config: z.record(z.string(), z.unknown()),
  // 'night' and 'mihrab' are retired but still accepted: screens saved before
  // they were replaced must remain editable. Both resolve to 'sky' at render
  // time (see THEME_ALIASES in components/display/themes).
  theme: z.enum(['default', 'sky', 'paper', 'ivory', 'globe', 'night', 'mihrab']),
  theme_config: z.record(
    z.string(),
    z.union([z.string().max(500), z.number(), z.boolean()])
  ),
  display_config: z.object({
    rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
    zoom: z.number().min(0.8).max(1),
    use24Hour: z.boolean(),
    fixedTimes: z.partialRecord(z.enum(FIXABLE_PRAYERS), z.string().regex(TIME_24H)),
    iqamah: z.partialRecord(
      z.enum(FIXABLE_PRAYERS),
      z.union([
        z.strictObject({ after: z.number().int().min(1).max(MAX_IQAMAH_MINUTES) }),
        z.strictObject({ at: z.string().regex(TIME_24H) }),
      ])
    ),
    blackout: z.object({
      enabled: z.boolean(),
      minutes: z.number().min(1).max(60),
    }),
    controlQr: z.object({
      enabled: z.boolean(),
    }),
    announcements: z.object({
      enabled: z.boolean(),
      layout: z.enum(['full', 'split']),
      intervalMin: z.number().min(1).max(120),
      showSeconds: z.number().min(3).max(60),
      items: z
        .array(
          z.object({
            path: z.string().max(300),
            url: z.string().url().max(600),
            kind: z.enum(['image', 'video', 'google-slides']),
          })
        )
        .max(12),
    }),
    // Optional so a settings page loaded before this existed still saves.
    calendar: z
      .object({
        enabled: z.boolean(),
        offset: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
      })
      .optional(),
  }),
});

export type ScreenSettingsInput = z.infer<typeof screenSettingsSchema>;

/** A PIN is four to eight digits. Shared by the client fields and the server. */
export const PIN_RE = /^\d{4,8}$/;
