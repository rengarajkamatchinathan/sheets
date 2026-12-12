"use client";

/*
 * Revision tracking UI (web and desktop):
 * - RevisionControl: the global Start / Stop button + modal on the Topics page.
 * - RevisionDot: freshness dot (green today, orange yesterday, red older) or a check when done.
 * - RevisionPill: a topic's status in the running revision (Topics list).
 * - MarkStatusButton / MarkStatusDialog: set status + note for a topic / pattern in the
 *   running revision, and mark it done.
 * Data is one RevisionData snapshot (see lib/revision.ts); writes go through the actions.
 */
import { useEffect, useState, useTransition } from "react";
import { Check, ChevronRight, History, Loader2, Play, Trash2 } from "lucide-react";
import { deleteRevision, saveRevisionEntry, setRevisionDone, startRevision, stopRevision } from "@/app/actions";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addDays, dayKey, prettyDay, timeAgo } from "@/lib/dates";
import {
  REVISION_STATUSES,
  STATUS_LABEL,
  activeSession,
  doneMark,
  entryFor,
  formatClock,
  formatDuration,
  freshness,
  lastRevisedAt,
  sessionDuration,
  sessionNumber,
  type RevisionData,
  type RevisionEntry,
  type RevisionSession,
  type RevisionStatus,
} from "@/lib/revision";
import { cn } from "@/lib/utils";

const DOT_COLOR = { fresh: "var(--color-easy)", due: "var(--color-medium)", stale: "var(--color-hard)" } as const;
const STATUS_PILL: Record<RevisionStatus, string> = { revised: "text-easy bg-easy-bg", weak: "text-medium bg-medium-bg" };

/** Ticks every second while `on` (for the running timer). */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

// ── Dot & pill ──────────────────────────────────────────────────────────

/** `patternId` undefined = a topic (counts its patterns' revisions too). */
export function RevisionDot({ data, topicId, patternId }: { data?: RevisionData; topicId: number; patternId?: number | null }) {
  if (!data) return null;
  const done = doneMark(data, topicId, patternId ?? null);
  if (done) {
    return (
      <Check
        role="img"
        aria-label={`Revision done · ${prettyDay(dayKey(new Date(done.doneAt)))}`}
        className="size-3.5 flex-none text-easy"
        strokeWidth={3}
      />
    );
  }
  const last = lastRevisedAt(data, topicId, patternId);
  const f = freshness(last);
  if (!f || !last) return null;
  const label = `Revised ${timeAgo(new Date(last))}`;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      suppressHydrationWarning
      className="inline-block size-2 flex-none rounded-full"
      style={{ background: DOT_COLOR[f] }}
    />
  );
}

/** A topic's status in the running revision: its own entry, else the worst of its patterns'. */
function sessionStatus(data: RevisionData, revisionId: number, topicId: number): RevisionStatus | null {
  const own = entryFor(data, revisionId, topicId, null);
  if (own) return own.status;
  const pats = data.entries.filter((e) => e.revisionId === revisionId && e.topicId === topicId);
  if (!pats.length) return null;
  return pats.some((e) => e.status === "weak") ? "weak" : "revised";
}

export function RevisionPill({ data, topicId }: { data?: RevisionData; topicId: number }) {
  const s = data && activeSession(data);
  const st = s ? sessionStatus(data, s.id, topicId) : null;
  if (!st) return null;
  return <span className={cn("flex-none rounded-full px-2 py-px text-[11px] font-medium", STATUS_PILL[st])}>{st === "weak" ? "Weak" : "Revised"}</span>;
}

// ── Global control (Topics page) ────────────────────────────────────────

export function RevisionControl({ data, topics }: { data: RevisionData; topics: { id: number; name: string }[] }) {
  const active = activeSession(data);
  const now = useNow(active != null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  return (
    <div className="flex items-center gap-1">
      <Dialog open={open} onOpenChange={setOpen}>
        {active ? (
          <DialogTrigger className="flex h-8 items-center gap-2 rounded-md bg-easy-bg px-2.5 text-[13px] font-medium text-easy hover:brightness-110">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-easy opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-easy" />
            </span>
            Revision #{sessionNumber(data, active.id)}
            <span className="font-mono" suppressHydrationWarning>
              {formatClock(now - Date.parse(active.startedAt)).replace(/^00:/, "")}
            </span>
          </DialogTrigger>
        ) : (
          <DialogTrigger className="flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] text-mute hover:bg-fg/5 hover:text-ink">
            <History className="size-4" /> Revision
          </DialogTrigger>
        )}
        <DialogContent className="max-h-[85vh] gap-0 overflow-y-auto border-line2 bg-panel p-5 sm:max-w-lg">
          <DialogTitle className="text-base font-semibold">Revision</DialogTitle>
          <DialogDescription className="sr-only">Start or stop a revision session and look back at past ones.</DialogDescription>
          {open && <RevisionPanel data={data} topics={topics} now={now} />}
        </DialogContent>
      </Dialog>
      {active && (
        <button
          type="button"
          disabled={pending}
          onClick={() => start(() => stopRevision(active.id, active.note))}
          className="flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-ink hover:bg-fg/5 disabled:opacity-50"
        >
          {pending && <Loader2 className="size-3.5 animate-spin" />}
          Stop
        </button>
      )}
    </div>
  );
}

function RevisionPanel({ data, topics, now }: { data: RevisionData; topics: { id: number; name: string }[]; now: number }) {
  const active = activeSession(data);
  const [note, setNote] = useState(active?.note ?? "");
  const [pending, start] = useTransition();
  const [expanded, setExpanded] = useState<number | null>(null);

  const past = data.sessions.filter((s) => s.endedAt != null);
  const totalMs = past.reduce((a, s) => a + sessionDuration(s), 0);
  const weekStart = addDays(dayKey(new Date(now)), -6);
  const thisWeek = past.filter((s) => dayKey(new Date(s.startedAt)) >= weekStart).length;

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Revisions" value={String(past.length)} />
        <Stat label="Total time" value={formatDuration(totalMs)} />
        <Stat label="Last 7 days" value={String(thisWeek)} />
      </div>

      {active ? (
        <div className="flex flex-col gap-3 rounded-xl bg-easy-bg/60 p-3.5 ring-1 ring-easy/20">
          <div className="flex items-center gap-2.5">
            <span className="size-2 rounded-full bg-easy" />
            <span className="font-mono text-2xl font-semibold text-ink" suppressHydrationWarning>
              {formatClock(now - Date.parse(active.startedAt))}
            </span>
            <span className="ml-auto text-xs text-mute">
              #{sessionNumber(data, active.id)} · started {timeOf(active.startedAt)}
            </span>
          </div>
          <EntryList data={data} session={active} topics={topics} empty="Nothing marked yet — open a topic and use Mark status." />
          <label className="text-xs text-mute">
            Session note (optional)
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              className="mt-1 h-9 w-full rounded-lg border border-line2 bg-side px-3 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => start(() => stopRevision(active.id, note))}
              className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg bg-brand text-sm font-semibold text-brand-ink hover:bg-brand-soft disabled:opacity-50"
            >
              {pending && <Loader2 className="size-4 animate-spin" />}
              Stop &amp; save
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (confirm("Discard this revision and everything marked in it?")) start(() => deleteRevision(active.id));
              }}
              className="h-9 rounded-lg px-3.5 text-sm text-soft hover:bg-fg/5 disabled:opacity-50"
            >
              Discard
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => start(() => startRevision())}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-brand-ink hover:bg-brand-soft disabled:opacity-50"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" fill="currentColor" />}
          Start revision
        </button>
      )}

      <section aria-label="Past revisions">
        <h3 className="mb-1 text-[11px] font-semibold tracking-wide text-faint uppercase">Past revisions</h3>
        {past.length === 0 && <p className="py-2 text-[13px] text-mute">None yet.</p>}
        <ul>
          {past.map((s) => {
            const isOpen = expanded === s.id;
            const names = [...new Set(data.entries.filter((e) => e.revisionId === s.id).map((e) => e.topicId))]
              .map((id) => topics.find((t) => t.id === id)?.name)
              .filter(Boolean);
            return (
              <li key={s.id} className="border-t border-line/60">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpanded(isOpen ? null : s.id)}
                  className="flex w-full items-start gap-3 py-2.5 text-left hover:bg-fg/[0.02]"
                >
                  <ChevronRight className={cn("mt-0.5 size-3.5 flex-none text-faint transition-transform", isOpen && "rotate-90")} />
                  <span className="w-20 flex-none text-[13px] font-medium text-ink">
                    #{sessionNumber(data, s.id)} <span className="font-normal text-mute">{prettyDay(dayKey(new Date(s.startedAt)))}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs text-soft">{names.length ? names.join(", ") : "No topics marked"}</span>
                    {s.note && <span className="block truncate text-xs text-mute">{s.note}</span>}
                  </span>
                  <span className="flex-none font-mono text-xs text-soft">{formatDuration(sessionDuration(s))}</span>
                </button>
                {isOpen && (
                  <div className="flex flex-col gap-2 pb-3 pl-6">
                    <span className="text-xs text-mute">
                      {timeOf(s.startedAt)} – {s.endedAt && timeOf(s.endedAt)}
                    </span>
                    <EntryList data={data} session={s} topics={topics} empty="No topics were marked." />
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (confirm(`Delete revision #${sessionNumber(data, s.id)}?`)) start(() => deleteRevision(s.id));
                      }}
                      className="flex items-center gap-1.5 self-start rounded-md px-1.5 py-1 text-xs text-hard hover:bg-hard-bg disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" /> Delete revision
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-fg/[0.03] px-3 py-2">
      <div className="text-[11px] text-mute">{label}</div>
      <div className="mt-0.5 font-mono text-lg font-semibold text-ink">{value}</div>
    </div>
  );
}

function EntryList({
  data,
  session,
  topics,
  empty,
}: {
  data: RevisionData;
  session: RevisionSession;
  topics: { id: number; name: string }[];
  empty: string;
}) {
  const entries = data.entries
    .filter((e) => e.revisionId === session.id)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  if (!entries.length) return <p className="text-xs text-mute">{empty}</p>;
  return (
    <ul className="flex flex-col gap-1.5">
      {entries.map((e: RevisionEntry) => (
        <li key={e.id} className="flex items-baseline gap-2 text-[13px]">
          <span className={cn("flex-none rounded-full px-2 py-px text-[11px] font-medium", STATUS_PILL[e.status])}>
            {e.status === "weak" ? "Weak" : "Revised"}
          </span>
          <span className="flex-none font-medium text-ink">
            {topics.find((t) => t.id === e.topicId)?.name ?? "Deleted topic"}
            {e.patternId != null && <span className="font-normal text-mute"> · pattern</span>}
          </span>
          {e.note && <span className="min-w-0 truncate text-mute">{e.note}</span>}
        </li>
      ))}
    </ul>
  );
}

// ── Mark status (topic page, pattern menu) ──────────────────────────────

type Scope = { data?: RevisionData; topicId: number; patternId: number | null; name: string };

function MarkStatusForm({ data, topicId, patternId, name, onDone }: Scope & { onDone: () => void }) {
  const d = data ?? { sessions: [], entries: [], marks: [] };
  const active = activeSession(d);
  const entry = active ? entryFor(d, active.id, topicId, patternId) : null;
  const wasDone = doneMark(d, topicId, patternId) != null;
  const [status, setStatus] = useState<RevisionStatus | null>(entry?.status ?? null);
  const [note, setNote] = useState(entry?.note ?? "");
  const [done, setDone] = useState(wasDone);
  const [pending, start] = useTransition();
  const what = patternId == null ? "topic" : "pattern";

  const save = () =>
    start(async () => {
      if (active && (status !== (entry?.status ?? null) || note.trim() !== (entry?.note ?? ""))) {
        await saveRevisionEntry(active.id, topicId, patternId, status, note);
      }
      if (done !== wasDone) await setRevisionDone(topicId, patternId, done);
      onDone();
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <span className="truncate text-[13px] font-semibold text-ink">Mark status · {name}</span>
        {active && <span className="ml-auto flex-none text-[11px] text-mute">Revision #{sessionNumber(d, active.id)}</span>}
      </div>
      {active ? (
        <>
          <div role="radiogroup" aria-label="Status in this revision" className="grid grid-cols-2 gap-1.5">
            {REVISION_STATUSES.map((s) => {
              const on = status === s;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setStatus(on ? null : s)}
                  className={cn(
                    "h-9 rounded-lg text-[13px] font-medium ring-1",
                    on ? cn(STATUS_PILL[s], s === "revised" ? "ring-easy/50" : "ring-medium/50") : "text-soft ring-line2 hover:bg-fg/5",
                  )}
                >
                  {STATUS_LABEL[s]}
                </button>
              );
            })}
          </div>
          <label className="text-xs text-mute">
            Note
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="What to remember next time…"
              className="mt-1 w-full resize-none rounded-lg border border-line2 bg-side px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-brand focus:outline-none"
            />
          </label>
        </>
      ) : (
        <p className="text-xs text-mute">Start a revision on the Topics page to set a status and note.</p>
      )}
      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
        <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} className="size-4 accent-[var(--color-easy)]" />
        Mark {what} as done
      </label>
      <button
        type="button"
        disabled={pending}
        onClick={save}
        className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-brand text-sm font-semibold text-brand-ink hover:bg-brand-soft disabled:opacity-50"
      >
        {pending && <Loader2 className="size-4 animate-spin" />}
        Save
      </button>
    </div>
  );
}

/** Topic header button: shows the topic's status in the running revision. */
export function MarkStatusButton({ data, topicId, name }: { data?: RevisionData; topicId: number; name: string }) {
  const [open, setOpen] = useState(false);
  const active = data && activeSession(data);
  const st = active ? (entryFor(data, active.id, topicId, null)?.status ?? null) : null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px]",
          st ? STATUS_PILL[st] : "text-mute hover:bg-fg/5 hover:text-ink",
        )}
      >
        <Check className="size-4" />
        {st ? STATUS_LABEL[st] : "Mark status"}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 border border-line2 bg-pop p-4 text-ink shadow-2xl">
        {open && <MarkStatusForm data={data} topicId={topicId} patternId={null} name={name} onDone={() => setOpen(false)} />}
      </PopoverContent>
    </Popover>
  );
}

/** Opened from a pattern's ⋯ menu. */
export function MarkStatusDialog({
  data,
  topicId,
  pattern,
  onClose,
}: {
  data?: RevisionData;
  topicId: number;
  pattern: { id: number; name: string } | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={pattern != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-0 border-line2 bg-panel p-5 sm:max-w-sm">
        <DialogTitle className="sr-only">Mark status</DialogTitle>
        <DialogDescription className="sr-only">Status and note for this pattern in the running revision.</DialogDescription>
        {pattern && <MarkStatusForm data={data} topicId={topicId} patternId={pattern.id} name={pattern.name} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
