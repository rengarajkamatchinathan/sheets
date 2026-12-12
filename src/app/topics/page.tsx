import Link from "next/link";
import IntentLink from "@/components/IntentLink";
import { Check, LayoutGrid, List, Plus, Search } from "lucide-react";
import { createTopic } from "@/app/actions";
import FilterMenu from "@/components/FilterMenu";
import { btnPrimary, inputCls } from "@/components/kit";
import { RevisionControl } from "@/components/Revision";
import TopicCards from "@/components/TopicCards";
import { loadRevisions, loadTopics, searchProblems } from "@/lib/queries";
import { cn } from "@/lib/utils";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "progress", label: "In progress" },
  { key: "new", label: "Not started" },
  { key: "done", label: "Completed" },
] as const;

const DIFF_COLOR = { Easy: "text-easy", Medium: "text-medium", Hard: "text-hard" } as const;


export default async function TopicsPage({ searchParams }: PageProps<"/topics">) {

  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const filter = typeof sp.f === "string" ? sp.f : "all";
  const view = sp.view === "grid" ? "grid" : "list";

  const [all, matches, revision] = await Promise.all([loadTopics(), q ? searchProblems(q) : Promise.resolve([]), loadRevisions()]);
  const totalSolved = all.reduce((a, t) => a + t.solved, 0);
  const total = all.reduce((a, t) => a + t.total, 0);

  const topics = all.filter((t) => {
    if (q && !t.name.toLowerCase().includes(q.toLowerCase())) return false;
    if (filter === "progress") return t.solved > 0 && t.solved < t.total;
    if (filter === "new") return t.solved === 0;
    if (filter === "done") return t.total > 0 && t.solved === t.total;
    return true;
  });

  const href = (f: string, v: string = view) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (f !== "all") p.set("f", f);
    if (v !== "list") p.set("view", v);
    const s = p.toString();
    return s ? `/topics?${s}` : "/topics";
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Topics</h1>
        <span className="font-mono text-[13px] text-mute">
          {totalSolved}/{total}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <RevisionControl data={revision} topics={all.map((t) => ({ id: t.id, name: t.name }))} />
          <form action="/topics" className="relative">
            {filter !== "all" && <input type="hidden" name="f" value={filter} />}
            {view !== "list" && <input type="hidden" name="view" value={view} />}
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-mute" />
            <label className="sr-only" htmlFor="q">
              Search
            </label>
            <input
              id="q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Search"
              className="h-8 w-44 rounded-md bg-transparent pr-2 pl-8 text-[13px] text-ink placeholder:text-mute hover:bg-fg/5 focus:w-60 focus:bg-fg/5 focus:outline-none transition-[width]"
            />
          </form>
          <details className="relative">
            <summary className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-[13px] text-mute hover:bg-fg/5 hover:text-ink [&::-webkit-details-marker]:hidden">
              <Plus className="size-4" /> Topic
            </summary>
            <form
              action={createTopic}
              className="absolute right-0 z-10 mt-1 flex w-80 flex-col gap-3 rounded-xl border border-line2 bg-pop p-4 shadow-2xl"
            >
              <label className="text-xs text-mute">
                Name
                <input name="name" required className={`${inputCls} mt-1`} placeholder="e.g. Segment Trees" />
              </label>
              <label className="text-xs text-mute">
                Description (optional)
                <input name="description" className={`${inputCls} mt-1`} />
              </label>
              <button className={btnPrimary}>Create topic</button>
            </form>
          </details>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3 text-[13px]">
        <FilterMenu
          activeCount={filter !== "all" ? 1 : 0}
          resetHref={href("all")}
          sections={[
            {
              key: "progress",
              title: "Progress",
              options: FILTERS.map((f) => ({ label: f.label, href: href(f.key), active: filter === f.key })),
            },
          ]}
        />
        {filter !== "all" && (
          <span className="text-mute">
            {FILTERS.find((f) => f.key === filter)?.label} · {topics.length}
          </span>
        )}
        <nav aria-label="View" className="ml-auto flex items-center gap-0.5">
          {(
            [
              ["list", "List view", List],
              ["grid", "Grid view", LayoutGrid],
            ] as const
          ).map(([v, label, Icon]) => (
            <Link
              key={v}
              href={href(filter, v)}
              aria-label={label}
              title={label}
              aria-current={view === v ? "true" : undefined}
              className={cn(
                "flex size-7 items-center justify-center rounded-md",
                view === v ? "bg-fg/[0.06] text-ink" : "text-mute hover:text-ink",
              )}
            >
              <Icon className="size-4" />
            </Link>
          ))}
        </nav>
      </div>

      {q && matches.length > 0 && (
        <section aria-label="Matching problems">
          <h2 className="mb-1 text-xs text-mute">
            Problems matching “{q}” · {matches.length}
          </h2>
          <ul>
            {matches.map((m) => (
              <li key={m.id}>
                <IntentLink href={`/problems/${m.id}`} className="flex h-10 items-center gap-3 rounded-lg px-2 text-sm hover:bg-fg/[0.025]">
                  {m.status === "Solved" ? (
                    <Check className="size-3.5 flex-none text-easy" />
                  ) : (
                    <span className="size-3.5 flex-none" />
                  )}
                  <span className="min-w-0 flex-1 truncate text-soft">{m.title}</span>
                  <span className="hidden text-xs text-mute sm:inline">{m.topicName}</span>
                  <span className={cn("w-12 text-right text-xs", DIFF_COLOR[m.difficulty])}>
                    {m.difficulty === "Medium" ? "Med" : m.difficulty}
                  </span>
                </IntentLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      {topics.length === 0 ? (
        <p className="text-sm text-mute">No topics match.</p>
      ) : (
        <TopicCards topics={topics} view={view} reorderable={!q && filter === "all"} revision={revision} />
      )}
    </div>
  );
}

