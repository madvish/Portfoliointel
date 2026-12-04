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
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3.5 dark:border-[#202B40]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-[#94A3B8]">{description}</p>
        </div>
        <span className="rounded-md bg-[#7778F5]/15 px-2.5 py-0.5 font-mono text-xs font-medium text-[#5D5EE5] ring-1 ring-[#7778F5]/30 dark:text-[#A5A6FA]">
          {phase}
        </span>
      </div>

      <div className="saas-card p-5">
        <div className="saas-eyebrow">
          Scaffold Ready · Planned Modules
        </div>
        <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
          {plannedItems.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#7778F5]" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
