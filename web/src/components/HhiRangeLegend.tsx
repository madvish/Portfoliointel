import { HHI_RANGE_BANDS } from "../lib/format";

/** Compact 3-line color-coded HHI interpretation guide. */
export function HhiRangeLegend() {
  return (
    <div className="mt-1.5 space-y-0.5 text-[10px] font-medium leading-tight num-tabular">
      {HHI_RANGE_BANDS.map((band) => (
        <div key={band.label} className={band.colorClass}>
          {band.label}
        </div>
      ))}
    </div>
  );
}
