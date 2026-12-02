import { describe, expect, it } from "vitest";
import { buildStub, payForTech, stubPdfName } from "./calc";
import { stubPdfBytes } from "./downloadStubPdf";
import type { PayrollData, RepairOrder, Tech } from "./types";

const settings = {
  shopName: "Hofer's Mobile Mechanics LLC",
  localTrip: 15,
  extendedTrip: 35,
  mileageRate: 0.7,
  weekStartsOn: 1 as const,
};

const lonnie: Tech = {
  id: "lonnie",
  firstName: "Lonnie",
  lastName: "Gonzales",
  phone: "",
  email: "",
  address: "1027 S Whitney St, Aransas Pass, TX 78336",
  hourlyRate: 25,
  commissionRate: 0.05,
  payMethod: "zelle",
  initials: "LG",
  active: true,
  startedOn: "2026-01-01",
};

function order(partial: Partial<RepairOrder> & Pick<RepairOrder, "id" | "roNumber" | "completedOn" | "lines">): RepairOrder {
  return {
    customerName: "",
    vehicle: "",
    travelKind: "local",
    additionalMiles: 0,
    tripOverride: null,
    travelTechId: "lonnie",
    reimbursements: [],
    rateSnapshot: [],
    appliedShop: null,
    sourceText: "",
    ...partial,
  };
}

function data(orders: RepairOrder[], payouts: PayrollData["payouts"] = []): PayrollData {
  return { settings, techs: [lonnie], orders, payouts, changelog: [] };
}

describe("pay from the weekly stubs", () => {
  it("keeps saved RO rates when the tech or shop rates change later", () => {
    const ro = order({
      id: "767",
      roNumber: "767",
      completedOn: "2026-10-19",
      travelKind: "extended",
      appliedShop: { localTrip: 15, extendedTrip: 35, mileageRate: 0.7 },
      rateSnapshot: [{ techId: "lonnie", hourlyRate: 25, commissionRate: 0.05 }],
      lines: [
        {
          id: "l",
          name: "Power Steering Pump Replacement",
          billedHours: 1.3,
          laborAmount: 162.4,
          earnableHours: 1.3,
          techId: "lonnie",
        },
      ],
    });
    const raised = { ...lonnie, hourlyRate: 40, commissionRate: 0.2 };
    const pay = payForTech(ro, raised, {
      settings: { ...settings, localTrip: 50, extendedTrip: 90, mileageRate: 3 },
      payouts: [],
    });
    expect(pay).toMatchObject({ flat: 32.5, commission: 8.12, trip: 35, total: 75.62 });
  });

  it("pays extended travel and section commission on RO 767", () => {
    const ro = order({
      id: "767",
      roNumber: "767",
      completedOn: "2026-10-19",
      customerName: "Rick Lehouillier",
      vehicle: "2012 Ram 2500",
      travelKind: "extended",
      lines: [
        {
          id: "l",
          name: "Power Steering Pump Replacement",
          billedHours: 1.3,
          laborAmount: 162.4,
          earnableHours: 1.3,
          techId: "lonnie",
        },
      ],
    });
    const pay = payForTech(ro, lonnie, data([ro]));
    expect(pay).toMatchObject({ hours: 1.3, flat: 32.5, commission: 8.12, trip: 35, misc: 0, total: 75.62 });
  });

  it("keeps reimbursements out of trip pay on RO 781", () => {
    const ro = order({
      id: "781",
      roNumber: "781",
      completedOn: "2026-10-25",
      travelKind: "local",
      lines: [
        {
          id: "l",
          name: "Brake light switch",
          billedHours: 5.2,
          laborAmount: 575,
          earnableHours: 5.2,
          techId: "lonnie",
        },
      ],
      reimbursements: [{ id: "r", techId: "lonnie", label: "Travel-Non Local Parts Pick up", amount: 50 }],
    });
    expect(payForTech(ro, lonnie, data([ro]))).toMatchObject({
      flat: 130,
      commission: 28.75,
      trip: 15,
      misc: 50,
      total: 223.75,
    });
  });

  it("matches week 3 totals, including a partial advance", () => {
    const orders = [
      order({
        id: "790",
        roNumber: "790",
        completedOn: "2026-11-06",
        lines: [
          {
            id: "a",
            name: "Valve cover gasket",
            billedHours: 3.1,
            laborAmount: 312.4,
            earnableHours: 3.1,
            techId: "lonnie",
          },
        ],
      }),
      order({
        id: "791",
        roNumber: "791",
        completedOn: "2026-11-07",
        lines: [
          {
            id: "b",
            name: "LEVEL 1 DIAGNOSTICS",
            billedHours: 1.6,
            laborAmount: 125,
            earnableHours: 1.6,
            techId: "lonnie",
          },
        ],
      }),
      order({
        id: "784a",
        roNumber: "784a",
        completedOn: "2026-11-07",
        tripOverride: 40.25,
        lines: [
          {
            id: "c",
            name: "Fuel Pump Replacement",
            billedHours: 1.3,
            laborAmount: 162.4,
            earnableHours: 1.3,
            techId: "lonnie",
          },
        ],
      }),
    ];
    const stub = buildStub(
      data(orders, [
        {
          id: "p",
          techId: "lonnie",
          orderId: "790",
          amount: 40,
          method: "zelle",
          confirmation: "ADV",
          paidOn: "2026-11-06",
          kind: "advance",
        },
      ]),
      lonnie,
      "2026-11-02",
    );
    expect(stub.hours).toBe(6);
    expect(stub.flat).toBe(150);
    expect(stub.commission).toBe(29.99);
    expect(stub.trip).toBe(70.25);
    expect(stub.total).toBe(250.24);
    expect(stub.paid).toBe(40);
    expect(stub.remaining).toBe(210.24);
    expect(stub.rows[0].statusLine).toBe("Unpaid");
    expect(stub.rows[0].advanceLines[0]).toBe(
      "Pay advance $40.00 (2026-11-06 ZELLE $40.00). Still owed $68.12",
    );
  });

  it("labels a same-week daily payout the way the stub did", () => {
    const ro = order({
      id: "776",
      roNumber: "776",
      completedOn: "2026-10-24",
      customerName: "Beatrice Martinez",
      vehicle: "2022 Honda Passport",
      lines: [
        {
          id: "l",
          name: "Battery Replacement",
          billedHours: 1.2,
          laborAmount: 75,
          earnableHours: 1.2,
          techId: "lonnie",
        },
      ],
    });
    const stub = buildStub(
      data(
        [ro],
        [
          {
            id: "p",
            techId: "lonnie",
            orderId: "776",
            amount: 48.75,
            method: "zelle",
            confirmation: "Z1",
            paidOn: "2026-10-24",
            kind: "daily",
          },
        ],
      ),
      lonnie,
      "2026-10-19",
    );
    expect(stub.rows[0].statusLine).toBe("Paid daily - 2026-10-24 - ZELLE");
    expect(stub.rows[0].total).toBe(48.75);
    expect(stub.remaining).toBe(0);
  });

  it("keeps week 5 and week 6 historical pay exact, including one advance", () => {
    const week5 = [
      order({
        id: "798",
        roNumber: "798",
        completedOn: "",
        historyWeek: "2026-11-16",
        customerName: "Ysenia Granados",
        lines: [
          {
            id: "a",
            name: "Battery replacement, diagnostics, and check-in inspection",
            billedHours: 2.3,
            laborAmount: 212.6,
            earnableHours: 2.3,
            techId: "lonnie",
          },
        ],
      }),
      order({
        id: "799",
        roNumber: "799",
        completedOn: "",
        historyWeek: "2026-11-16",
        customerName: "William Boyce",
        vehicle: "Honda CR-V",
        lines: [
          {
            id: "b",
            name: "Diagnostics and check-in inspection",
            billedHours: 1.6,
            laborAmount: 125,
            earnableHours: 1.6,
            techId: "lonnie",
          },
        ],
      }),
    ];
    const week6 = [
      ["800", "Juanita LaHaye", 425, 141.25],
      ["802", "Kristin Gutierrez", 250, 92.5],
      ["806", "Luis Picanes", 150, 67.5],
      ["808", "Jeff Parsons", 198, 89.9],
    ].map(([id, customer, labor, total]) =>
      order({
        id: String(id),
        roNumber: String(id),
        completedOn: "",
        historyWeek: "2026-11-23",
        customerName: String(customer),
        historicalTotal: Number(total),
        lines: [
          {
            id: `${id}-line`,
            name: "",
            billedHours: 0,
            laborAmount: Number(labor),
            earnableHours: 0,
            techId: "lonnie",
          },
        ],
      }),
    );
    const payout = (
      orderId: string,
      amount: number,
      paidOn: string,
      kind: "week" | "advance",
      extra: { includedInSettlement?: boolean; weekOf?: string } = {},
    ) => ({
      id: orderId + kind,
      techId: "lonnie",
      orderId: extra.includedInSettlement ? "" : orderId,
      amount,
      method: "zelle" as const,
      confirmation: "",
      paidOn,
      kind,
      ...extra,
    });
    const payroll = data(
      [...week5, ...week6],
      [
        payout("798", 83.13, "2026-11-22", "week"),
        payout("799", 61.25, "2026-11-22", "week"),
        payout("800", 141.25, "2026-11-29", "week"),
        payout("802", 92.5, "2026-11-29", "week"),
        payout("806", 67.5, "2026-11-29", "week"),
        payout("808", 89.9, "2026-11-29", "week"),
        payout("week6-advance", 60, "2026-11-29", "advance", {
          includedInSettlement: true,
          weekOf: "2026-11-23",
        }),
      ],
    );
    const first = buildStub(payroll, lonnie, "2026-11-16");
    const second = buildStub(payroll, lonnie, "2026-11-23");
    expect(first.hours).toBe(3.9);
    expect(first.total).toBe(144.38);
    expect(first.paid).toBe(144.38);
    expect(first.remaining).toBe(0);
    expect(first.rows.every((row) => row.componentsKnown)).toBe(true);
    expect(second.hoursKnown).toBe(false);
    expect(second.rows.map((row) => row.total)).toEqual([141.25, 92.5, 67.5, 89.9]);
    expect(second.rows.every((row) => !row.componentsKnown)).toBe(true);
    expect(second.total).toBe(391.15);
    expect(second.paid).toBe(391.15);
    expect(second.remaining).toBe(0);
    expect(second.settlementNote).toBe(
      "Pay advance $60.00 is included in the amount paid. Final payout $331.15.",
    );
    const pdf = new TextDecoder().decode(stubPdfBytes(second));
    expect(pdf.startsWith("%PDF")).toBe(true);
    expect(pdf).toContain("Juanita LaHaye");
    expect(pdf).toContain("$391.15");
    expect(pdf).toContain("Final payout $331.15");
    expect(roundAdded(first.total, second.total)).toBe(535.53);
  });

  it("names the PDF with the tech, payroll week, and pay period", () => {
    const orders = [
      order({
        id: "767",
        roNumber: "767",
        completedOn: "2026-10-19",
        lines: [{ id: "l", name: "Job", billedHours: 1, laborAmount: 100, earnableHours: 1, techId: "lonnie" }],
      }),
    ];
    expect(stubPdfName(lonnie, "2026-10-19", orders)).toBe("Lonnie Gonzales Week 1 2026-10-19 to 2026-10-25");
    expect(stubPdfName(lonnie, "2026-11-16", orders)).toBe("Lonnie Gonzales Week 5 2026-11-16 to 2026-11-22");
    expect(stubPdfName(lonnie, "2026-11-23", orders)).toBe("Lonnie Gonzales Week 6 2026-11-23 to 2026-11-29");
  });
});

function roundAdded(left: number, right: number): number {
  return Math.round((left + right) * 100) / 100;
}
