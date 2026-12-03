interface PagePlaceholderProps {
  title: string;
  phase: string;
  description: string;
  plannedItems: string[];
}

export function PagePlaceholder({
  title,
  phase,
  description,
  plannedItems,
}: PagePlaceholderProps) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3 dark:border-zinc-800">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
            {title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">{description}</p>
        </div>
        <span className="rounded border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 font-mono text-xs font-medium text-sky-600 dark:text-sky-400">
          {phase}
        </span>
      </div>

      <div className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-zinc-400">
          Scaffold Ready · Planned Modules
        </div>
        <ul className="mt-2.5 space-y-1.5 text-sm text-slate-700 dark:text-zinc-300">
          {plannedItems.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
