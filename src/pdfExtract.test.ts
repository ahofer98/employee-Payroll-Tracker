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

  it("reads a Shop Manager repair order into job groups", () => {
    const parsed = parseRepairOrderText(`
      Repair Order #807
      Created: 11/25/26 09:20 AM
      Updated: 12/01/26 03:05 PM
      Luis Picanes  (Authorizer)  2016 Ram 1500
      ITEM  DESCRIPTION  LABOR  QTY/HRS  PRICE/RATE  TOTAL
      Check-In Inspection  75.00
      Flat Fee  MOBILE SERVICE CALL FEE  75.00  75.00
      Labor  Check-In Inspection  Custom Labor  0.60  0.00  0.00
      Rate
      Note  Work Performed:
      Take 4 clear exterior photos showing all four sides of the vehicle: Front, Rear, Driver Side, and Passenger Side.
      Tune Up and PMI  708.66
      Labor  PMI-Preventative Maintenance Inspection  Gas Shop Rate  1.00  125.00  125.00
      Labor  Spark Plug:Remove & Replace - Ignition System -  Gas Shop Rate  2.30  125.00  287.50
      Ignition System
      Part  SPARK PLUG - Spark Plug  16  18.51  296.16
      Door Lock Actuator Replacement Passenger Rear Door  300.31
      Labor  Power Door Lock Actuator:Remove & Replace -  Gas Shop Rate  1.30  125.00  162.50
      Rear Door - Lock Actuator, R&R - Rear Door
      Repair Order #807
      Hofer's Mobile Mechanics LLC
      2050 Admiral Ln
      HEADLIGHT RESTORATION SERVICE  250.50
      Labor  Driver-side restoration  Gas Shop Rate  0.75  125.00  93.75
      Labor  Passenger-side restoration  Gas Shop Rate  0.75  125.00  93.75
      Part  Restoration Kit  1  63.00  63.00
      Radiator Cap Replacement  37.26
      Part  Radiator Cap  1  37.26  37.26
      Discount  Customer Loyalty Discount  -25.00  -25.00
      All work performed only with customer authorization.
      Parts:  $534.23
      Labor:  $762.50
      X  Date 12-01-2026
      Customer Signature
    `);
    expect(parsed.roNumber).toBe("807");
    expect(parsed.completedOn).toBe("2026-12-01");
    expect(parsed.customerName).toBe("Luis Picanes");
    expect(parsed.vehicle).toBe("2016 Ram 1500");
    expect(parsed.lines).toEqual([
      { name: "Check-In Inspection", billedHours: 0.6, laborAmount: 0 },
      { name: "PMI-Preventative Maintenance Inspection", billedHours: 1, laborAmount: 125 },
      { name: "Spark Plug:Remove & Replace - Ignition System -", billedHours: 2.3, laborAmount: 287.5 },
      { name: "Door Lock Actuator Replacement Passenger Rear Door", billedHours: 1.3, laborAmount: 162.5 },
      { name: "Driver-side restoration", billedHours: 0.75, laborAmount: 93.75 },
      { name: "Passenger-side restoration", billedHours: 0.75, laborAmount: 93.75 },
    ]);
  });
});
