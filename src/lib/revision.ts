/*
 * Revision tracking: shared types and pure helpers (web + desktop).
 * The whole revision dataset is small, so screens get one snapshot (`RevisionData`) and
 * derive everything — active session, dots, per-topic status — from it here.
 */
import { addDays, dayKey } from "./dates";

export type RevisionStatus = "revised" | "weak";
export const REVISION_STATUSES: RevisionStatus[] = ["revised", "weak"];
export const STATUS_LABEL: Record<RevisionStatus, string> = { revised: "Revised", weak: "Weak · redo" };

/** Timestamps are ISO strings on both web and desktop. */
export type RevisionSession = { id: number; startedAt: string; endedAt: string | null; note: string };
export type RevisionEntry = {
  id: number;
  revisionId: number;
  topicId: number;
  patternId: number | null;
  status: RevisionStatus;
  note: string;
  updatedAt: string;
};
export type RevisionMark = { id: number; topicId: number; patternId: number | null; doneAt: string };

/** Sessions are newest first. */
export type RevisionData = { sessions: RevisionSession[]; entries: RevisionEntry[]; marks: RevisionMark[] };

export const EMPTY_REVISIONS: RevisionData = { sessions: [], entries: [], marks: [] };

export function isRevisionStatus(s: unknown): s is RevisionStatus {
  return s === "revised" || s === "weak";
}

export function activeSession(d: RevisionData): RevisionSession | null {
  return d.sessions.find((s) => s.endedAt == null) ?? null;
}

/** Display number of a session (#1 = the oldest). */
export function sessionNumber(d: RevisionData, id: number) {
  const i = d.sessions.findIndex((s) => s.id === id);
  return i === -1 ? 0 : d.sessions.length - i;
}

const samePattern = (a: number | null, b: number | null) => (a ?? null) === (b ?? null);

/** The latest entry for exactly this scope in a session (patternId null = the whole topic). */
export function entryFor(d: RevisionData, revisionId: number, topicId: number, patternId: number | null) {
  let best: RevisionEntry | null = null;
  for (const e of d.entries) {
    if (e.revisionId !== revisionId || e.topicId !== topicId || !samePattern(e.patternId, patternId)) continue;
    if (!best || e.updatedAt > best.updatedAt) best = e;
  }
  return best;
}

/** The topic's own status in a session (its patterns don't count here). */
export function topicStatusIn(d: RevisionData, revisionId: number, topicId: number): RevisionStatus | null {
  return entryFor(d, revisionId, topicId, null)?.status ?? null;
}

/**
 * Last time this was revised. A topic counts its patterns' entries too
 * (`patternId` undefined); a pattern only its own.
 */
export function lastRevisedAt(d: RevisionData, topicId: number, patternId?: number | null): string | null {
  let last: string | null = null;
  for (const e of d.entries) {
    if (e.topicId !== topicId) continue;
    if (patternId !== undefined && !samePattern(e.patternId, patternId)) continue;
    if (!last || e.updatedAt > last) last = e.updatedAt;
  }
  return last;
}

export function doneMark(d: RevisionData, topicId: number, patternId: number | null): RevisionMark | null {
  return d.marks.find((m) => m.topicId === topicId && samePattern(m.patternId, patternId)) ?? null;
}

export type Freshness = "fresh" | "due" | "stale";

/** Calendar days in the app timezone: today → fresh, yesterday → due, older → stale. */
export function freshness(iso: string | null, now: Date = new Date()): Freshness | null {
  if (!iso) return null;
  const today = dayKey(now);
  const k = dayKey(new Date(iso));
  if (k >= today) return "fresh";
  if (k === addDays(today, -1)) return "due";
  return "stale";
}

/** "<1m", "12m", "1h 05m". */
export function formatDuration(ms: number) {
  const mins = Math.max(0, Math.floor(ms / 60000));
  if (mins < 1) return "<1m";
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
}

/** "00:12:34" */
export function formatClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

export function sessionDuration(s: RevisionSession, now: number = Date.now()) {
  return (s.endedAt ? Date.parse(s.endedAt) : now) - Date.parse(s.startedAt);
}
