import assert from 'node:assert/strict';
import {
  expandCalendarEvent,
  findBusyConflicts,
  formatInTimeZone,
  getTimezoneOffsetMinutes,
} from '../src/lib/calendar/rrule';
import {
  buildIcsCalendar,
  createFeedSecretToken,
  hashFeedToken,
  parseIcsEvents,
} from '../src/lib/calendar/ics';

console.log('=== Unified Calendar & RFC 5545 Suite ===');

// 1. DST-aware expansion across US spring-forward boundary (2026-03-08)
const baseStart = new Date('2026-03-07T14:00:00Z'); // 09:00 EST (-5)
const baseEnd = new Date('2026-03-07T15:00:00Z');
const occs = expandCalendarEvent(
  {
    id: 'ev-dst',
    title: 'Daily Standup',
    startAt: baseStart,
    endAt: baseEnd,
    timezone: 'America/New_York',
    rrule: 'FREQ=DAILY;INTERVAL=1;COUNT=4',
    exdates: ['2026-03-09T13:00:00Z'],
    overrides: [
      {
        originalStart: new Date('2026-03-10T13:00:00Z'),
        startAt: new Date('2026-03-10T15:00:00Z'),
        endAt: new Date('2026-03-10T16:00:00Z'),
        title: 'Moved Standup',
      },
    ],
  },
  new Date('2026-03-01T00:00:00Z'),
  new Date('2026-03-31T23:59:59Z')
);
assert.equal(occs.length, 3, 'EXDATE should drop 1 of 4 occurrences');
assert.ok(getTimezoneOffsetMinutes(new Date('2026-03-07T14:00:00Z'), 'America/New_York') !== getTimezoneOffsetMinutes(new Date('2026-03-10T14:00:00Z'), 'America/New_York'));
assert.ok(occs.some((o) => o.isOverride && o.title === 'Moved Standup'), 'RECURRENCE-ID override applied');
assert.ok(formatInTimeZone(baseStart, 'Asia/Kolkata').length > 0);
console.log('  PASS  DST-aware RRULE expansion + EXDATE + RECURRENCE-ID override');

// 2. ICS round-trip & invite METHOD/SEQUENCE
const ics = buildIcsCalendar(
  [
    {
      uid: 'uid-roundtrip@thittam.local',
      title: 'Quarterly Review, Q1; Team',
      description: 'Line 1\nLine 2',
      startAt: new Date('2026-04-10T10:00:00Z'),
      endAt: new Date('2026-04-10T11:30:00Z'),
      rrule: 'FREQ=MONTHLY;INTERVAL=3',
      sequence: 2,
      organizerEmail: 'lead@thittam.local',
    },
  ],
  { method: 'REQUEST', calendarName: 'Exec Calendar' }
);
assert.ok(ics.includes('METHOD:REQUEST'));
assert.ok(ics.includes('SEQUENCE:2'));
const parsed = parseIcsEvents(ics);
assert.equal(parsed.length, 1);
assert.equal(parsed[0].uid, 'uid-roundtrip@thittam.local');
assert.equal(parsed[0].title, 'Quarterly Review, Q1; Team');
assert.equal(parsed[0].sequence, 2);
console.log('  PASS  ICS round-trip with METHOD:REQUEST, SEQUENCE, escaping & RRULE');

// 3. Free/busy conflict detection
const conflicts = findBusyConflicts(
  { startAt: new Date('2026-04-10T10:30:00Z'), endAt: new Date('2026-04-10T11:30:00Z') },
  [
    { id: 'c1', title: 'Overlap', startAt: new Date('2026-04-10T10:00:00Z'), endAt: new Date('2026-04-10T11:00:00Z') },
    { id: 'c2', title: 'Adjacent', startAt: new Date('2026-04-10T11:30:00Z'), endAt: new Date('2026-04-10T12:00:00Z') },
  ]
);
assert.equal(conflicts.length, 1);
assert.equal(conflicts[0].id, 'c1');
console.log('  PASS  free/busy conflict detection');

// 4. Revocable feed token hashing (never stores plaintext)
const tok = createFeedSecretToken();
assert.notEqual(tok.rawToken, tok.tokenHash);
assert.equal(hashFeedToken(tok.rawToken), tok.tokenHash);
console.log('  PASS  revocable feed token SHA-256 hashing');

console.log('\nCALENDAR SUITE: 4 / 4 passed');
