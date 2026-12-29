import crypto from 'crypto';

export interface IcsEventInput {
  uid: string;
  title: string;
  description?: string | null;
  location?: string | null;
  meetingLink?: string | null;
  startAt: Date;
  endAt: Date;
  allDay?: boolean;
  rrule?: string | null;
  exdates?: string[];
  sequence?: number;
  cancelled?: boolean;
  organizerEmail?: string;
}

function escapeIcsText(val: string): string {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function unescapeIcsText(val: string): string {
  return String(val || '')
    .replace(/\\n/g, '\n')
    .replace(/\\;/g, ';')
    .replace(/\\,/g, ',')
    .replace(/\\\\/g, '\\');
}

function fmtIcsDateTime(d: Date, allDay = false): string {
  const iso = d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return allDay ? iso.slice(0, 8) : iso;
}

export function buildIcsCalendar(
  events: IcsEventInput[],
  opts: { calendarName?: string; method?: 'PUBLISH' | 'REQUEST' | 'CANCEL' } = {}
): string {
  const method = opts.method || 'PUBLISH';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Thittam PM//Unified Calendar//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    `X-WR-CALNAME:${escapeIcsText(opts.calendarName || 'Thittam Calendar')}`,
  ];

  const stamp = fmtIcsDateTime(new Date(), false);
  for (const ev of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.uid}`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`SEQUENCE:${ev.sequence ?? 0}`);
    lines.push(`STATUS:${ev.cancelled ? 'CANCELLED' : 'CONFIRMED'}`);
    if (ev.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${fmtIcsDateTime(ev.startAt, true)}`);
      lines.push(`DTEND;VALUE=DATE:${fmtIcsDateTime(ev.endAt, true)}`);
    } else {
      lines.push(`DTSTART:${fmtIcsDateTime(ev.startAt, false)}`);
      lines.push(`DTEND:${fmtIcsDateTime(ev.endAt, false)}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    const descParts = [ev.description || '', ev.meetingLink ? `Meeting: ${ev.meetingLink}` : ''].filter(Boolean);
    if (descParts.length) lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    if (ev.location) lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    if (ev.rrule) lines.push(`RRULE:${ev.rrule.replace(/^RRULE:/i, '')}`);
    if (ev.exdates?.length) {
      lines.push(`EXDATE:${ev.exdates.map((d) => fmtIcsDateTime(new Date(d), false)).join(',')}`);
    }
    if (ev.organizerEmail) lines.push(`ORGANIZER:mailto:${ev.organizerEmail}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

function parseIcsDate(raw: string): { date: Date; allDay: boolean } | null {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/);
  if (!m) return null;
  if (!m[4]) {
    return { date: new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))), allDay: true };
  }
  return {
    date: new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]))),
    allDay: false,
  };
}

export function parseIcsEvents(icsText: string): Array<{
  uid: string;
  title: string;
  description: string;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  rrule?: string;
  sequence: number;
}> {
  const unfolded = String(icsText || '').replace(/\r?\n[ \t]/g, '');
  const blocks = unfolded.split('BEGIN:VEVENT').slice(1);
  const out = [];

  for (const block of blocks) {
    const body = block.split('END:VEVENT')[0] || '';
    const map = new Map<string, string>();
    for (const line of body.split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx <= 0) continue;
      const key = line.slice(0, idx).split(';')[0].toUpperCase();
      map.set(key, line.slice(idx + 1).trim());
    }
    const dtStart = parseIcsDate(map.get('DTSTART') || '');
    if (!dtStart) continue;
    const dtEnd = parseIcsDate(map.get('DTEND') || '') || {
      date: new Date(dtStart.date.getTime() + 3_600_000),
      allDay: dtStart.allDay,
    };
    out.push({
      uid: map.get('UID') || crypto.randomUUID(),
      title: unescapeIcsText(map.get('SUMMARY') || 'Untitled Event'),
      description: unescapeIcsText(map.get('DESCRIPTION') || ''),
      startAt: dtStart.date,
      endAt: dtEnd.date,
      allDay: dtStart.allDay,
      rrule: map.get('RRULE') || undefined,
      sequence: Number.parseInt(map.get('SEQUENCE') || '0', 10) || 0,
    });
  }
  return out;
}

export function createFeedSecretToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(24).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  return { rawToken, tokenHash };
}

export function hashFeedToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
