/**
 * RFC 5545 RRULE Parser, DST/Cross-Timezone Expander, Override Handling & Free/Busy Helper.
 * Uses native Intl.DateTimeFormat (zero external dependencies).
 */

export interface CalendarOccurrenceInput {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date;
  allDay?: boolean;
  timezone?: string;
  rrule?: string | null;
  exdates?: string[] | null;
  overrides?: Array<{ originalStart: Date; cancelled?: boolean; startAt: Date; endAt: Date; title?: string }>;
}

export interface ExpandedOccurrence {
  eventId: string;
  title: string;
  startAt: Date;
  endAt: Date;
  originalStart: Date;
  timezone: string;
  allDay: boolean;
  isRecurring: boolean;
  isOverride: boolean;
}

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

export function parseRRule(rule: string): {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | null;
  interval: number;
  count: number | null;
  until: Date | null;
  byDay: string[];
} {
  const parts = String(rule || '')
    .toUpperCase()
    .replace(/^RRULE:/, '')
    .split(';')
    .filter(Boolean);
  const map = new Map<string, string>();
  for (const p of parts) {
    const [k, v] = p.split('=');
    if (k && v) map.set(k.trim(), v.trim());
  }
  const freqRaw = map.get('FREQ');
  const freq = freqRaw === 'DAILY' || freqRaw === 'WEEKLY' || freqRaw === 'MONTHLY' ? freqRaw : null;
  const interval = Math.max(1, Number.parseInt(map.get('INTERVAL') || '1', 10) || 1);
  const count = map.has('COUNT') ? Math.max(1, Number.parseInt(map.get('COUNT')!, 10) || 1) : null;
  let until: Date | null = null;
  if (map.has('UNTIL')) {
    const u = map.get('UNTIL')!;
    const m = u.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/);
    if (m) {
      until = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 23), Number(m[5] || 59), Number(m[6] || 59)));
    }
  }
  const byDay = (map.get('BYDAY') || '').split(',').map((d) => d.trim()).filter(Boolean);
  return { freq, interval, count, until, byDay };
}

/**
 * Computes the UTC offset in minutes for an instant in a target IANA time zone (DST-aware).
 */
export function getTimezoneOffsetMinutes(date: Date, timeZone: string): number {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
    const localAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      parts.hour === '24' ? 0 : Number(parts.hour),
      Number(parts.minute),
      Number(parts.second)
    );
    return Math.round((localAsUtc - date.getTime()) / 60000);
  } catch {
    return 0;
  }
}

export function formatInTimeZone(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/**
 * Expands a single event (with optional RRULE, EXDATE, and RECURRENCE-ID overrides)
 * inside [windowStart, windowEnd], preserving wall-clock time across DST shifts.
 */
export function expandCalendarEvent(
  event: CalendarOccurrenceInput,
  windowStart: Date,
  windowEnd: Date,
  maxInstances = 200
): ExpandedOccurrence[] {
  const tz = event.timezone || 'UTC';
  const durationMs = Math.max(60_000, event.endAt.getTime() - event.startAt.getTime());
  const exSet = new Set((event.exdates || []).map((d) => new Date(d).toISOString().slice(0, 10)));
  const overrideMap = new Map(
    (event.overrides || []).map((o) => [o.originalStart.toISOString().slice(0, 16), o])
  );

  if (!event.rrule) {
    if (event.endAt < windowStart || event.startAt > windowEnd) return [];
    return [
      {
        eventId: event.id,
        title: event.title,
        startAt: event.startAt,
        endAt: event.endAt,
        originalStart: event.startAt,
        timezone: tz,
        allDay: Boolean(event.allDay),
        isRecurring: false,
        isOverride: false,
      },
    ];
  }

  const parsed = parseRRule(event.rrule);
  if (!parsed.freq) return [];

  const baseOffsetMin = getTimezoneOffsetMinutes(event.startAt, tz);
  const results: ExpandedOccurrence[] = [];
  let cursor = new Date(event.startAt.getTime());
  let totalGenerated = 0;

  for (let guard = 0; guard < 1000 && results.length < maxInstances; guard++) {
    if (parsed.count && totalGenerated >= parsed.count) break;
    if (parsed.until && cursor > parsed.until) break;
    if (cursor > windowEnd) break;

    const dayCode = DAY_CODES[cursor.getUTCDay()];
    const dayAllowed = parsed.freq !== 'WEEKLY' || parsed.byDay.length === 0 || parsed.byDay.includes(dayCode);

    if (dayAllowed) {
      totalGenerated += 1;
      // Preserve wall-clock hour/minute across DST boundaries in event's own timezone
      const curOffsetMin = getTimezoneOffsetMinutes(cursor, tz);
      const dstShiftMs = (baseOffsetMin - curOffsetMin) * 60_000;
      const occStart = new Date(cursor.getTime() + dstShiftMs);
      const occEnd = new Date(occStart.getTime() + durationMs);
      const dateKey = occStart.toISOString().slice(0, 10);
      const override = overrideMap.get(occStart.toISOString().slice(0, 16));

      if (!exSet.has(dateKey)) {
        if (override) {
          if (!override.cancelled && override.endAt >= windowStart && override.startAt <= windowEnd) {
            results.push({
              eventId: event.id,
              title: override.title || event.title,
              startAt: override.startAt,
              endAt: override.endAt,
              originalStart: occStart,
              timezone: tz,
              allDay: Boolean(event.allDay),
              isRecurring: true,
              isOverride: true,
            });
          }
        } else if (occEnd >= windowStart && occStart <= windowEnd) {
          results.push({
            eventId: event.id,
            title: event.title,
            startAt: occStart,
            endAt: occEnd,
            originalStart: occStart,
            timezone: tz,
            allDay: Boolean(event.allDay),
            isRecurring: true,
            isOverride: false,
          });
        }
      }
    }

    // Advance cursor
    if (parsed.freq === 'DAILY') {
      cursor = new Date(cursor.getTime() + parsed.interval * 86_400_000);
    } else if (parsed.freq === 'WEEKLY') {
      if (parsed.byDay.length > 0) {
        cursor = new Date(cursor.getTime() + 86_400_000);
        // Jump ahead on Sunday when INTERVAL > 1
        if (parsed.interval > 1 && cursor.getUTCDay() === 0) {
          cursor = new Date(cursor.getTime() + (parsed.interval - 1) * 7 * 86_400_000);
        }
      } else {
        cursor = new Date(cursor.getTime() + parsed.interval * 7 * 86_400_000);
      }
    } else {
      const next = new Date(cursor.getTime());
      next.setUTCMonth(next.getUTCMonth() + parsed.interval);
      cursor = next;
    }
  }

  return results;
}

/** Detects overlapping intervals for free/busy & conflict warnings. */
export function findBusyConflicts(
  candidate: { startAt: Date; endAt: Date },
  existing: Array<{ id: string; title: string; startAt: Date; endAt: Date }>
) {
  return existing.filter(
    (ev) => ev.startAt < candidate.endAt && ev.endAt > candidate.startAt
  );
}
