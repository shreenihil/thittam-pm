'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Plus,
  Rss,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { copyTextSafely } from '@/lib/compat';

type CalView = 'month' | 'week' | 'day' | 'agenda' | 'timeline';

interface CalItem {
  id: string;
  sourceId: string;
  source: 'event' | 'task' | 'milestone';
  title: string;
  eventType: string;
  visibility?: string;
  mandatory?: boolean;
  startAt: string;
  endAt: string;
  allDay?: boolean;
  timezone?: string;
  isRecurring?: boolean;
  meetingLink?: string | null;
  status?: string;
  rsvpStatus?: string | null;
  acked?: boolean;
  assigneeName?: string | null;
}

export default function CalendarPage() {
  const [view, setView] = useState<CalView>('month');
  const [cursor, setCursor] = useState(() => new Date());
  const [items, setItems] = useState<CalItem[]>([]);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [displayTz, setDisplayTz] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [secondaryTz, setSecondaryTz] = useState('UTC');
  const [notice, setNotice] = useState('');

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState('MEETING');
  const [visibility, setVisibility] = useState('PROJECT');
  const [mandatory, setMandatory] = useState(false);
  const [startAt, setStartAt] = useState(() => new Date(Date.now() + 3_600_000).toISOString().slice(0, 16));
  const [endAt, setEndAt] = useState(() => new Date(Date.now() + 7_200_000).toISOString().slice(0, 16));
  const [rrule, setRrule] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [attendees, setAttendees] = useState('');

  // Feeds
  const [feeds, setFeeds] = useState<Array<{ id: string; label: string; scope: string }>>([]);
  const [newFeedUrl, setNewFeedUrl] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      setView('agenda');
    }
  }, []);

  const windowBounds = useMemo(() => {
    const start = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), 1));
    const end = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0, 23, 59, 59));
    return { start, end };
  }, [cursor]);

  const loadCalendar = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        start: windowBounds.start.toISOString(),
        end: windowBounds.end.toISOString(),
      });
      const res = await fetch(`/api/calendar?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data.items) ? data.items : []);
      }
      const fRes = await fetch('/api/calendar/feeds');
      if (fRes.ok) {
        const fd = await fRes.json();
        setFeeds(fd.feeds || []);
      }
    } catch {
      // ignore offline
    }
  }, [windowBounds]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  const filtered = useMemo(
    () => items.filter((i) => typeFilter === 'ALL' || i.eventType === typeFilter),
    [items, typeFilter]
  );

  const overdueItems = useMemo(() => {
    const now = Date.now();
    return filtered.filter((i) => i.source === 'task' && i.status !== 'DONE' && new Date(i.endAt).getTime() < now);
  }, [filtered]);

  // Month grid cells
  const daysInMonth = useMemo(() => {
    const year = cursor.getUTCFullYear();
    const month = cursor.getUTCMonth();
    const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Array.from({ length: count }, (_, idx) => {
      const day = idx + 1;
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayItems = filtered.filter((it) => it.startAt.slice(0, 10) === dateStr || it.endAt.slice(0, 10) === dateStr);
      return { day, dateStr, dayItems };
    });
  }, [cursor, filtered]);

  const flash = (m: string) => {
    setNotice(m);
    window.setTimeout(() => setNotice(''), 3500);
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/calendar/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        eventType,
        visibility,
        mandatory,
        startAt: new Date(startAt).toISOString(),
        endAt: new Date(endAt).toISOString(),
        timezone: displayTz,
        rrule: rrule || undefined,
        meetingLink: meetingLink || undefined,
        attendees: attendees.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      flash(data.error || 'Could not create event.');
      return;
    }
    setTitle('');
    setRrule('');
    setMeetingLink('');
    setAttendees('');
    setShowCreate(false);
    flash(data.conflicts?.length ? `Event saved (note: overlaps ${data.conflicts.length} other event(s)).` : 'Event created.');
    await loadCalendar();
  };

  const handleRsvp = async (sourceId: string, status: 'ACCEPTED' | 'DECLINED' | 'TENTATIVE') => {
    const res = await fetch('/api/calendar/rsvp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: sourceId, action: 'rsvp', status }),
    });
    const data = await res.json().catch(() => ({}));
    flash(res.ok ? `RSVP updated: ${status}` : data.error || 'RSVP rejected.');
    if (res.ok) await loadCalendar();
  };

  const handleAck = async (sourceId: string) => {
    const res = await fetch('/api/calendar/rsvp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: sourceId, action: 'ack' }),
    });
    if (res.ok) {
      flash('Announcement acknowledged.');
      await loadCalendar();
    }
  };

  const handleCreateFeed = async () => {
    const res = await fetch('/api/calendar/feeds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'USER', label: 'My Thittam Feed' }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.feedUrl) {
      const fullUrl = `${window.location.origin}${data.feedUrl}`;
      setNewFeedUrl(fullUrl);
      await copyTextSafely(fullUrl);
      flash('ICS feed created and copied (save now — token shown once).');
      await loadCalendar();
    }
  };

  const handleRevokeFeed = async (id: string) => {
    await fetch(`/api/calendar/feeds?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    flash('Calendar feed revoked.');
    await loadCalendar();
  };

  const fmtTime = (iso: string, tz: string) => {
    try {
      return new Intl.DateTimeFormat('en-US', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
    } catch {
      return iso.slice(0, 16);
    }
  };

  return (
    <div className="flex-1 pb-12" style={{ color: 'var(--text-primary)' }}>
      <Header
        title="Unified Calendar"
        subtitle="Tasks, milestones, org events, leave, holidays, RSVP, and revocable ICS feeds"
      />

      <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-4 text-xs">
        {notice && (
          <div role="status" aria-live="polite" className="p-2.5 border flex items-center gap-2" style={{ borderRadius: 'var(--card-radius)', borderColor: 'var(--action-primary)', background: 'var(--surface-raised)' }}>
            <CheckCircle2 size={14} style={{ color: 'var(--action-primary)' }} />
            <span>{notice}</span>
          </div>
        )}

        {/* Overdue strip */}
        {overdueItems.length > 0 && (
          <div className="p-2.5 border flex flex-wrap items-center gap-2" style={{ borderRadius: 'var(--card-radius)', borderColor: 'var(--status-danger)', background: 'var(--surface-raised)' }}>
            <AlertTriangle size={14} style={{ color: 'var(--status-danger)' }} />
            <strong>{overdueItems.length} overdue deadline(s)</strong>
            <span style={{ color: 'var(--text-muted)' }}>— {overdueItems.slice(0, 3).map((i) => i.title).join(', ')}</span>
          </div>
        )}

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 glass-panel p-3">
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label="Previous month" onClick={() => setCursor(new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() - 1, 1)))} className="p-1.5 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}><ChevronLeft size={14} /></button>
            <span className="font-semibold min-w-[130px] text-center">
              {cursor.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}
            </span>
            <button type="button" aria-label="Next month" onClick={() => setCursor(new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1)))} className="p-1.5 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}><ChevronRight size={14} /></button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['month', 'week', 'day', 'agenda', 'timeline'] as CalView[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className="px-2.5 py-1 border capitalize font-medium"
                style={{
                  borderRadius: 'var(--card-radius)',
                  borderColor: view === v ? 'var(--action-primary)' : 'var(--border-hairline)',
                  color: view === v ? 'var(--action-primary)' : 'var(--text-muted)',
                }}
              >
                {v}
              </button>
            ))}

            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter event type" className="border px-2 py-1" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
              <option value="ALL">All types</option>
              <option value="MEETING">Meetings</option>
              <option value="ORG_EVENT">Org Events</option>
              <option value="ANNOUNCEMENT">Announcements</option>
              <option value="LEAVE">Leave</option>
              <option value="HOLIDAY">Holidays</option>
              <option value="DEADLINE">Task Deadlines</option>
              <option value="MILESTONE">Milestones</option>
            </select>

            <button
              type="button"
              onClick={() => setShowCreate((s) => !s)}
              className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold"
              style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}
            >
              <Plus size={13} /> New Event
            </button>
          </div>
        </div>

        {/* Time zone comparison bar */}
        <div className="flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <span className="inline-flex items-center gap-1"><Clock size={12} /> Primary TZ: <strong>{displayTz}</strong></span>
          <label className="inline-flex items-center gap-1">
            Secondary TZ:
            <select value={secondaryTz} onChange={(e) => setSecondaryTz(e.target.value)} className="border px-1.5 py-0.5 text-[11px]" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--badge-radius)' }}>
              <option value="UTC">UTC</option>
              <option value="America/New_York">America/New_York</option>
              <option value="Europe/London">Europe/London</option>
              <option value="Asia/Kolkata">Asia/Kolkata</option>
              <option value="Asia/Singapore">Asia/Singapore</option>
            </select>
          </label>
        </div>

        {/* Create Event Inline Panel */}
        {showCreate && (
          <form onSubmit={handleCreateEvent} className="glass-panel p-4 space-y-3">
            <h2 className="font-semibold flex items-center gap-1.5"><CalendarDays size={14} /> Create Calendar Event</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Event title" className="border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
              <select value={eventType} onChange={(e) => setEventType(e.target.value)} className="border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                <option value="MEETING">Meeting</option>
                <option value="ORG_EVENT">Org Event</option>
                <option value="ANNOUNCEMENT">Announcement</option>
                <option value="LEAVE">Leave</option>
                <option value="HOLIDAY">Holiday</option>
              </select>
              <select value={visibility} onChange={(e) => setVisibility(e.target.value)} className="border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                <option value="PROJECT">Project</option>
                <option value="DEPARTMENT">Department</option>
                <option value="ORG">Org-wide (leadership)</option>
                <option value="PRIVATE">Private</option>
                <option value="BUSY_ONLY">Busy only</option>
              </select>
              <input type="datetime-local" required value={startAt} onChange={(e) => setStartAt(e.target.value)} className="border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
              <input type="datetime-local" required value={endAt} onChange={(e) => setEndAt(e.target.value)} className="border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
              <select value={rrule} onChange={(e) => setRrule(e.target.value)} className="border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
                <option value="">Does not repeat</option>
                <option value="FREQ=DAILY;INTERVAL=1">Daily</option>
                <option value="FREQ=WEEKLY;INTERVAL=1">Weekly</option>
                <option value="FREQ=MONTHLY;INTERVAL=1">Monthly</option>
              </select>
              <input value={meetingLink} onChange={(e) => setMeetingLink(e.target.value)} placeholder="Meeting link (optional)" className="border px-2.5 py-1.5" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
              <input value={attendees} onChange={(e) => setAttendees(e.target.value)} placeholder="Attendee emails (comma-separated)" className="border px-2.5 py-1.5 sm:col-span-2" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }} />
            </div>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={mandatory} onChange={(e) => setMandatory(e.target.checked)} />
              <span>Mandatory (cannot be declined silently)</span>
            </label>
            <div className="flex gap-2">
              <button type="submit" className="px-3.5 py-1.5 font-semibold" style={{ background: 'var(--action-primary)', color: 'var(--action-primary-fg)', borderRadius: 'var(--card-radius)' }}>Save Event</button>
              <button type="button" onClick={() => setShowCreate(false)} className="px-3.5 py-1.5 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>Cancel</button>
            </div>
          </form>
        )}

        {/* Month Grid (with deadline density heatmap bar) */}
        {view === 'month' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5" role="grid" aria-label="Monthly calendar grid">
            {daysInMonth.map(({ day, dateStr, dayItems }) => {
              const densityColor =
                dayItems.length >= 4 ? 'var(--status-danger)' : dayItems.length >= 2 ? 'var(--status-warning)' : dayItems.length === 1 ? 'var(--action-primary)' : 'transparent';
              return (
                <div
                  key={dateStr}
                  role="gridcell"
                  className="min-h-[88px] p-2 border space-y-1"
                  style={{ background: 'var(--surface-raised)', borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}
                >
                  <div className="flex items-center justify-between text-[11px] tabular-data">
                    <span className="font-semibold">{day}</span>
                    {dayItems.length > 0 && <span className="w-2 h-2 rounded-full" style={{ background: densityColor }} title={`${dayItems.length} item(s)`} />}
                  </div>
                  {dayItems.slice(0, 3).map((it) => (
                    <div key={it.id} className="text-[10px] truncate px-1 py-0.5 border" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--badge-radius)' }} title={it.title}>
                      {it.title}
                    </div>
                  ))}
                  {dayItems.length > 3 && <div className="text-[10px]" style={{ color: 'var(--text-faint)' }}>+{dayItems.length - 3} more</div>}
                </div>
              );
            })}
          </div>
        )}

        {/* Agenda / Week / Day / Timeline list view */}
        {view !== 'month' && (
          <div className="space-y-2">
            {filtered.length === 0 ? (
              <div className="glass-panel p-6 text-center" style={{ color: 'var(--text-muted)' }}>No events or deadlines in this window.</div>
            ) : (
              filtered.map((it) => (
                <div key={it.id} className="glass-panel p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="font-semibold flex flex-wrap items-center gap-2">
                      <span>{it.title}</span>
                      <span className="px-1.5 py-0.5 text-[10px] border uppercase" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--badge-radius)' }}>{it.eventType}</span>
                      {it.mandatory && <span className="text-[10px] uppercase" style={{ color: 'var(--status-danger)' }}>Mandatory</span>}
                    </div>
                    <div className="text-[11px] tabular-data" style={{ color: 'var(--text-muted)' }}>
                      {fmtTime(it.startAt, displayTz)} ({displayTz}) · {fmtTime(it.startAt, secondaryTz)} ({secondaryTz})
                      {it.assigneeName ? ` · ${it.assigneeName}` : ''}
                    </div>
                  </div>
                  {it.source === 'event' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {it.eventType === 'ANNOUNCEMENT' && !it.acked && (
                        <button type="button" onClick={() => void handleAck(it.sourceId)} className="px-2 py-1 border text-[11px] font-medium" style={{ borderColor: 'var(--action-primary)', borderRadius: 'var(--card-radius)' }}>Acknowledge</button>
                      )}
                      <button type="button" onClick={() => void handleRsvp(it.sourceId, 'ACCEPTED')} className="px-2 py-1 border text-[11px]" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>Accept</button>
                      <button type="button" onClick={() => void handleRsvp(it.sourceId, 'TENTATIVE')} className="px-2 py-1 border text-[11px]" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>Maybe</button>
                      <button type="button" onClick={() => void handleRsvp(it.sourceId, 'DECLINED')} className="px-2 py-1 border text-[11px]" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>Decline</button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* ICS Feeds Panel */}
        <section className="glass-panel p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold flex items-center gap-1.5"><Rss size={14} style={{ color: 'var(--action-primary)' }} /> Revocable ICS Calendar Feeds</h2>
            <button type="button" onClick={() => void handleCreateFeed()} className="px-3 py-1 border font-medium" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
              Create feed link
            </button>
          </div>
          {newFeedUrl && (
            <div className="p-2 border font-mono text-[11px] break-all" style={{ background: 'var(--surface-canvas)', borderColor: 'var(--status-success)', borderRadius: 'var(--card-radius)' }}>
              {newFeedUrl}
            </div>
          )}
          {feeds.map((f) => (
            <div key={f.id} className="flex items-center justify-between border p-2" style={{ borderColor: 'var(--border-hairline)', borderRadius: 'var(--card-radius)' }}>
              <span>{f.label} <span style={{ color: 'var(--text-faint)' }}>({f.scope})</span></span>
              <button type="button" onClick={() => void handleRevokeFeed(f.id)} className="inline-flex items-center gap-1 px-2 py-0.5 border text-[11px]" style={{ borderColor: 'var(--status-danger)', color: 'var(--status-danger)', borderRadius: 'var(--badge-radius)' }}>
                <Trash2 size={11} /> Revoke
              </button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
