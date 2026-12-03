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
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#e8e2d6] pb-3 dark:border-[#20242e]">
        <div>
          <h1 className="font-serif text-2xl tracking-tight text-[#1a1815] dark:text-[#f2ede3]">
            {title}
          </h1>
          <p className="mt-1 text-sm text-[#645d52] dark:text-[#9c968a]">{description}</p>
        </div>
        <span className="rounded-md border border-champagne-600/35 bg-champagne-500/12 px-2.5 py-0.5 font-mono text-xs font-medium text-champagne-700 dark:border-champagne-500/35 dark:text-champagne-300">
          {phase}
        </span>
      </div>

      <div className="lux-panel p-5">
        <div className="lux-eyebrow font-mono">
          Scaffold Ready · Planned Modules
        </div>
        <ul className="mt-3 space-y-1.5 text-sm text-[#3b362e] dark:text-[#d5d0c5]">
          {plannedItems.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rotate-45 bg-champagne-600 dark:bg-champagne-400" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
