import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sparkline } from "../components/Sparkline";

describe("Sparkline", () => {
  it("colors upward and downward trends from the plotted series by default", () => {
    const { container: upContainer } = render(
      <Sparkline values={[100, 105, 112]} label="Up trend" />,
    );
    expect(upContainer.querySelector("polyline")?.getAttribute("class")).toContain(
      "stroke-emerald-500",
    );

    const { container: downContainer } = render(
      <Sparkline values={[120, 110, 95]} label="Down trend" />,
    );
    expect(downContainer.querySelector("polyline")?.getAttribute("class")).toContain(
      "stroke-red-500",
    );
  });

  it("centers flat lines vertically and downsamples long 1Y histories cleanly", () => {
    const { container: flatContainer } = render(
      <Sparkline values={[50, 50, 50]} height={20} label="Flat trend" />,
    );
    const flatPoints = flatContainer.querySelector("polyline")?.getAttribute("points") ?? "";
    expect(flatPoints).toContain(",10.0");

    const longSeries = Array.from({ length: 247 }, (_, i) => 100 + i);
    render(<Sparkline values={longSeries} label="BEL 1y trend" />);
    const svg = screen.getByRole("img", { name: "BEL 1y trend" });
    const pts = svg.querySelector("polyline")?.getAttribute("points")?.split(" ") ?? [];
    expect(pts.length).toBe(48);
  });
});
