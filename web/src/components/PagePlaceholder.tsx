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
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3.5 dark:border-[#263149]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
            {title}
          </h1>
          <p className="mt-1 text-sm font-normal text-slate-500 dark:text-[#A0AEC0]">{description}</p>
        </div>
        <span className="rounded-md bg-[#1B1A45] px-2.5 py-0.5 text-xs font-medium text-[#8585F5] ring-1 ring-[#8585F5]/30">
          {phase}
        </span>
      </div>

      <div className="saas-card p-5">
        <div className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
          Scaffold Ready · Planned Modules
        </div>
        <ul className="mt-3 space-y-2 text-sm font-normal text-slate-600 dark:text-[#A0AEC0]">
          {plannedItems.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8585F5]" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
