"use client";

// Topic list / grid on the Topics page (web and desktop). Drag a topic to reorder;
// only offered when nothing is filtered, so the drop position is unambiguous.
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { moveTopic } from "@/app/actions";
import { Ring } from "./kit";
import { RevisionDot, RevisionPill } from "./Revision";
import type { TopicStat } from "@/lib/queries";
import type { RevisionData } from "@/lib/revision";
import { cn } from "@/lib/utils";

type Move = { id: number; beforeId: number | null };

function applyMove(list: TopicStat[], m: Move): TopicStat[] {
  const moving = list.find((t) => t.id === m.id);
  if (!moving) return list;
  const rest = list.filter((t) => t.id !== m.id);
  const at = m.beforeId == null ? -1 : rest.findIndex((t) => t.id === m.beforeId);
  rest.splice(at === -1 ? rest.length : at, 0, moving);
  return rest;
}

export default function TopicCards({
  topics,
  view,
  reorderable,
  revision,
}: {
  topics: TopicStat[];
  view: "list" | "grid";
  reorderable: boolean;
  /** Revision snapshot for the freshness dots; omitted = no dots. */
  revision?: RevisionData;
}) {
  const [order, addMove] = useOptimistic(topics, applyMove);
  const [, start] = useTransition();
  const [dragId, setDragId] = useState<number | null>(null);
  // Drop target: insert before this topic id; null = at the end; undefined = none yet.
  const [beforeId, setBeforeId] = useState<number | null | undefined>(undefined);
  const grid = view === "grid";

  const noop = (id: number, before: number | null) => {
    const i = order.findIndex((t) => t.id === id);
    return before === id || (order[i + 1]?.id ?? null) === before;
  };

  const endDrag = () => {
    setDragId(null);
    setBeforeId(undefined);
  };

  const showLine = dragId != null && beforeId !== undefined && !noop(dragId, beforeId);

  return (
    <ul className={grid ? "grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3" : "flex flex-col gap-1.5"}>
      {order.map((t, i) => {
        const lineBefore = showLine && beforeId === t.id;
        const lineAfter = showLine && beforeId === null && i === order.length - 1;
        return (
          <li
            key={t.id}
            draggable={reorderable}
            onDragStart={(e) => {
              setDragId(t.id);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", `topic:${t.id}`);
            }}
            onDragEnd={endDrag}
            onDragOver={(e) => {
              if (dragId == null) return;
              e.preventDefault();
              // List: upper/lower half. Grid: left/right half.
              const r = e.currentTarget.getBoundingClientRect();
              const first = grid ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2;
              const before = first ? t.id : (order[i + 1]?.id ?? null);
              if (before !== beforeId) setBeforeId(before);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId != null && beforeId !== undefined && !noop(dragId, beforeId)) {
                const m = { id: dragId, beforeId };
                start(async () => {
                  addMove(m);
                  await moveTopic(m.id, m.beforeId);
                });
              }
              endDrag();
            }}
            className={cn("relative", dragId === t.id && "opacity-40")}
          >
            {lineBefore && <DropLine side={grid ? "left" : "top"} />}
            {lineAfter && <DropLine side={grid ? "right" : "bottom"} />}
            {grid ? <GridCard t={t} revision={revision} /> : <ListRow t={t} revision={revision} />}
          </li>
        );
      })}
    </ul>
  );
}

function DropLine({ side }: { side: "top" | "bottom" | "left" | "right" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute z-10 rounded bg-brand",
        side === "top" && "inset-x-3 -top-[4px] h-0.5",
        side === "bottom" && "inset-x-3 -bottom-[4px] h-0.5",
        side === "left" && "inset-y-3 -left-[7px] w-0.5",
        side === "right" && "inset-y-3 -right-[7px] w-0.5",
      )}
    />
  );
}

function Thin({ solved, total }: { solved: number; total: number }) {
  const done = total > 0 && solved === total;
  return (
    <span className="block h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
      <span
        className="block h-full rounded-full"
        style={{ width: `${total ? (solved / total) * 100 : 0}%`, background: done ? "var(--color-easy)" : "var(--color-brand)" }}
      />
    </span>
  );
}

function toGo(t: TopicStat) {
  if (t.total === 0) return "Empty";
  if (t.solved === t.total) return "Complete";
  return `${t.total - t.solved} to go`;
}

function ListRow({ t, revision }: { t: TopicStat; revision?: RevisionData }) {
  const done = t.total > 0 && t.solved === t.total;
  return (
    <Link
      prefetch
      href={`/topics/${t.slug}`}
      draggable={false}
      className="group flex min-h-14 items-center gap-3.5 rounded-xl bg-fg/[0.02] px-3.5 transition-colors hover:bg-fg/[0.045]"
    >
      <Ring value={t.solved} max={t.total} size={30} stroke={3}>
        {done && <Check className="size-3.5 text-easy" strokeWidth={3} />}
      </Ring>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[15px] font-medium text-ink">{t.name}</span>
          <RevisionDot data={revision} topicId={t.id} />
          <RevisionPill data={revision} topicId={t.id} />
        </span>
        <span className="text-xs text-mute">
          {toGo(t)} · {t.patterns} patterns
        </span>
      </span>
      <span className="hidden w-28 sm:block">
        <Thin solved={t.solved} total={t.total} />
      </span>
      <span className="w-12 text-right font-mono text-xs text-mute">
        {t.solved}/{t.total}
      </span>
    </Link>
  );
}

function GridCard({ t, revision }: { t: TopicStat; revision?: RevisionData }) {
  const done = t.total > 0 && t.solved === t.total;
  return (
    <Link
      prefetch
      href={`/topics/${t.slug}`}
      draggable={false}
      className="flex h-full flex-col gap-4 rounded-xl bg-fg/[0.02] p-4 transition-colors hover:bg-fg/[0.045]"
    >
      <span className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-2">
            <span className="text-[15px] font-medium text-ink">{t.name}</span>
            <RevisionDot data={revision} topicId={t.id} />
            <RevisionPill data={revision} topicId={t.id} />
          </span>
          <span className="mt-0.5 text-xs text-mute">{toGo(t)}</span>
        </span>
        <Ring value={t.solved} max={t.total} size={30} stroke={3}>
          {done && <Check className="size-3.5 text-easy" strokeWidth={3} />}
        </Ring>
      </span>
      <span className="mt-auto flex items-center gap-3">
        <span className="flex-1">
          <Thin solved={t.solved} total={t.total} />
        </span>
        <span className="font-mono text-xs text-mute">
          {t.solved}/{t.total}
        </span>
      </span>
    </Link>
  );
}
