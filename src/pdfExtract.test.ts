import { describe, expect, it } from "vitest";
import { parseRepairOrderText } from "./pdfExtract";

describe("parseRepairOrderText", () => {
  it("reads a labeled AllData-style ticket", () => {
    const parsed = parseRepairOrderText(`
      Repair Order #767
      Completed: 10/19/2026
      Customer: Rick Lehouillier
      Vehicle: 2012 Ram 2500

      Job Group: Power Steering Pump Replacement
      Labor Hours: 1.30
      Labor Amount: $162.40
    `);
    expect(parsed.roNumber).toBe("767");
    expect(parsed.completedOn).toBe("2026-10-19");
    expect(parsed.customerName).toBe("Rick Lehouillier");
    expect(parsed.vehicle).toBe("2012 Ram 2500");
    expect(parsed.lines).toEqual([
      { name: "Power Steering Pump Replacement", billedHours: 1.3, laborAmount: 162.4 },
    ]);
  });

  it("reads several sections and ignores the ticket total", () => {
    const parsed = parseRepairOrderText(`
      RO #772
      Date: 10/20/2026
      Customer Name: Cindy Waddell
      Vehicle: 2020 Jeep Wrangler

      Check-In Inspection
      0.30 hrs $25.00

      LEVEL 1 DIAGNOSTICS
      1.50 hours $150.00

      BATTERY SERVICE
      0.80 hrs $75.00

      Labor Total 2.60 $250.00
    `);
    expect(parsed.roNumber).toBe("772");
    expect(parsed.lines.map((line) => line.name)).toEqual([
      "Check-In Inspection",
      "LEVEL 1 DIAGNOSTICS",
      "BATTERY SERVICE",
    ]);
    expect(parsed.lines.reduce((sum, line) => sum + line.billedHours, 0)).toBeCloseTo(2.6);
  });
});
