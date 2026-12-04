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
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-[#111111]/15 pb-3 dark:border-[#2a2a36]">
        <div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-tight text-[#111111] dark:text-white">
            {title}
          </h1>
          <p className="mt-1 text-sm text-[#45454f] dark:text-[#9c9cac]">{description}</p>
        </div>
        <span className="border-2 border-[#111111] bg-neopop-500 px-2.5 py-0.5 font-mono text-xs font-bold text-white dark:border-white/80">
          {phase}
        </span>
      </div>

      <div className="neo-panel p-5">
        <div className="neo-eyebrow font-mono">
          Scaffold Ready · Planned Modules
        </div>
        <ul className="mt-3 space-y-1.5 text-sm text-[#2b2b35] dark:text-[#d0d0dc]">
          {plannedItems.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-2 h-2 w-2 shrink-0 border border-[#111111] bg-neopop-500 dark:border-white" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
