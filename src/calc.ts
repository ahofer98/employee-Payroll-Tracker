import { endOfWeek, startOfWeek, weekNumber } from "./dates";
import { money, percentLabel, roundHours, roundMoney, sumMoney } from "./money";
import {
  METHOD_LABEL,
  type PayrollData,
  type Payout,
  type RepairOrder,
  type Settings,
  type ShopRates,
  type Tech,
} from "./types";

export type TechRoPay = {
  techId: string;
  hours: number;
  flat: number;
  commission: number;
  trip: number;
  misc: number;
  total: number;
  jobNames: string[];
  commissionRate: number;
  componentsKnown: boolean;
};

export type StubAdvance = string;

export type StubRow = {
  orderId: string;
  roNumber: string;
  completedOn: string;
  statusLine: string;
  customerName: string;
  vehicle: string;
  jobGroups: string;
  reimbursementLine: string | null;
  advanceLines: StubAdvance[];
  componentsKnown: boolean;
  hours: number;
  flat: number;
  commission: number;
  commissionLabel: string;
  trip: number;
  misc: number;
  total: number;
  paid: number;
  remaining: number;
};

export type StubModel = {
  shopName: string;
  techName: string;
  address: string;
  payMethodLabel: string;
  weekStart: string;
  weekEnd: string;
  rows: StubRow[];
  hoursKnown: boolean;
  settlementNote: string | null;
  hours: number;
  flat: number;
  commission: number;
  trip: number;
  misc: number;
  total: number;
  paid: number;
  remaining: number;
  overpaid: number;
};

export function techDisplayName(tech: Pick<Tech, "firstName" | "lastName">): string {
  return `${tech.firstName} ${tech.lastName}`.trim();
}

export function stubPdfName(tech: Tech, weekStart: string, orders: RepairOrder[]): string {
  const marks = orders.flatMap((order) => {
    if (!techOnOrder(order, tech.id)) return [];
    return [order.completedOn, order.historyWeek ?? ""].filter(Boolean);
  });
  const first = marks.length ? marks.map((iso) => startOfWeek(iso)).sort()[0] : startOfWeek(weekStart);
  const start = startOfWeek(weekStart);
  const safeName = techDisplayName(tech).replace(/[\\/:*?"<>|]+/g, "").trim() || "Tech";
  return `${safeName} Week ${weekNumber(first, start)} ${start} to ${endOfWeek(start)}`;
}

export function makeInitials(firstName: string, lastName: string): string {
  return `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase();
}

export function cashConfirmation(date: string): string {
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `CASH-${date.replaceAll("-", "")}-${suffix}`;
}

export function effectiveTravelTech(order: RepairOrder): string {
  if (order.travelTechId) return order.travelTechId;
  const ids = [...new Set(order.lines.map((line) => line.techId).filter(Boolean))];
  return ids.length === 1 ? ids[0] : "";
}

export function resolveRates(order: RepairOrder, tech: Tech): { hourlyRate: number; commissionRate: number } {
  const snap = order.rateSnapshot.find((row) => row.techId === tech.id);
  if (snap) return snap;
  return { hourlyRate: tech.hourlyRate, commissionRate: tech.commissionRate };
}

export function shopRatesFor(order: RepairOrder, settings: Settings): ShopRates {
  return order.appliedShop ?? settings;
}

export function lockOrderRates(
  order: RepairOrder,
  previous: RepairOrder | undefined,
  techs: Tech[],
  settings: Settings,
): RepairOrder {
  const appliedShop = previous?.appliedShop ?? order.appliedShop ?? {
    localTrip: settings.localTrip,
    extendedTrip: settings.extendedTrip,
    mileageRate: settings.mileageRate,
  };
  const prior = previous?.rateSnapshot?.length ? previous.rateSnapshot : order.rateSnapshot;
  const rateSnapshot = prior.map((row) => ({ ...row }));
  const techIds = new Set(
    [
      ...order.lines.map((line) => line.techId),
      ...order.reimbursements.map((item) => item.techId),
      order.travelTechId,
    ].filter(Boolean),
  );
  for (const techId of techIds) {
    if (rateSnapshot.some((row) => row.techId === techId)) continue;
    const tech = techs.find((item) => item.id === techId);
    if (!tech) continue;
    rateSnapshot.push({ techId, hourlyRate: tech.hourlyRate, commissionRate: tech.commissionRate });
  }
  return { ...order, appliedShop, rateSnapshot };
}

export function tripDollars(order: RepairOrder, settings: Settings, techId: string): number {
  if (effectiveTravelTech(order) !== techId) return 0;
  if (order.tripOverride != null) return roundMoney(order.tripOverride);
  const shop = shopRatesFor(order, settings);
  const base = order.travelKind === "extended" ? shop.extendedTrip : shop.localTrip;
  return roundMoney(base + order.additionalMiles * shop.mileageRate);
}

export function payForTech(order: RepairOrder, tech: Tech, data: Pick<PayrollData, "settings" | "payouts">): TechRoPay | null {
  const rates = resolveRates(order, tech);
  const lines = order.lines.filter((line) => line.techId === tech.id);
  const hours = roundHours(lines.reduce((sum, line) => sum + line.earnableHours, 0));
  const flat = roundMoney(hours * rates.hourlyRate);
  const commission = sumMoney(lines.map((line) => roundMoney(line.laborAmount * rates.commissionRate)));
  const trip = tripDollars(order, data.settings, tech.id);
  const misc = sumMoney(
    order.reimbursements.filter((item) => item.techId === tech.id).map((item) => item.amount),
  );
  if (lines.length === 0 && trip === 0 && misc === 0) return null;
  const computed = sumMoney([flat, commission, trip, misc]);
  const recorded = order.historicalTotal;
  const componentsKnown = recorded == null || Math.abs(computed - recorded) < 0.001;
  return {
    techId: tech.id,
    hours,
    flat,
    commission,
    trip,
    misc,
    total: componentsKnown ? computed : recorded,
    jobNames: lines.map((line) => line.name).filter(Boolean),
    commissionRate: rates.commissionRate,
    componentsKnown,
  };
}

export function payoutsFor(payouts: Payout[], techId: string, orderId: string): Payout[] {
  return payouts
    .filter((payout) => payout.techId === techId && payout.orderId === orderId && !payout.includedInSettlement)
    .slice()
    .sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.id.localeCompare(b.id));
}

export function paidAmount(payouts: Payout[], techId: string, orderId: string): number {
  return sumMoney(payoutsFor(payouts, techId, orderId).map((payout) => payout.amount));
}

export function remainingAmount(total: number, paid: number): number {
  return Math.max(0, roundMoney(total - paid));
}

export function ordersTouchingTech(orders: RepairOrder[], techId: string): RepairOrder[] {
  return orders.filter((order) => techOnOrder(order, techId));
}

export function techOnOrder(order: RepairOrder, techId: string): boolean {
  return (
    order.lines.some((line) => line.techId === techId) ||
    order.reimbursements.some((item) => item.techId === techId) ||
    effectiveTravelTech(order) === techId
  );
}

export function ordersInWeek(orders: RepairOrder[], weekStart: string): RepairOrder[] {
  const weekEnd = endOfWeek(weekStart);
  return orders
    .filter((order) =>
      order.completedOn
        ? order.completedOn >= weekStart && order.completedOn <= weekEnd
        : order.historyWeek === weekStart,
    )
    .slice()
    .sort(compareOrders);
}

function compareOrders(a: RepairOrder, b: RepairOrder): number {
  const byDate = a.completedOn.localeCompare(b.completedOn);
  if (byDate !== 0) return byDate;
  const aNum = Number(a.roNumber.match(/\d+/)?.[0] ?? Number.MAX_SAFE_INTEGER);
  const bNum = Number(b.roNumber.match(/\d+/)?.[0] ?? Number.MAX_SAFE_INTEGER);
  if (aNum !== bNum) return aNum - bNum;
  return a.roNumber.localeCompare(b.roNumber);
}

function statusLine(pay: TechRoPay, payouts: Payout[]): string {
  const paid = sumMoney(payouts.map((payout) => payout.amount));
  const remaining = roundMoney(pay.total - paid);
  if (paid <= 0 || remaining > 0.009) return "Unpaid";
  const closing = [...payouts].reverse().find((payout) => payout.kind !== "advance") ?? payouts[payouts.length - 1];
  const method = METHOD_LABEL[closing.method];
  if (closing.kind === "daily") return `Paid daily - ${closing.paidOn} - ${method}`;
  if (closing.kind === "week") return `Paid week - ${closing.paidOn} - ${method}`;
  return `Paid - ${closing.paidOn} - ${method}`;
}

function advanceLines(pay: TechRoPay, payouts: Payout[]): string[] {
  const advances = payouts.filter((payout) => payout.kind === "advance");
  const paid = sumMoney(payouts.map((payout) => payout.amount));
  const remaining = remainingAmount(pay.total, paid);
  return advances.map((payout, index) => {
    const method = METHOD_LABEL[payout.method];
    const base = `Pay advance $${money(payout.amount)} (${payout.paidOn} ${method} $${money(payout.amount)})`;
    const last = index === advances.length - 1;
    return last && remaining > 0 ? `${base}. Still owed $${money(remaining)}` : base;
  });
}

export function buildStub(data: PayrollData, tech: Tech, weekStart: string): StubModel {
  const weekEnd = endOfWeek(weekStart);
  const rows: StubRow[] = [];
  for (const order of ordersInWeek(data.orders, weekStart)) {
    const pay = payForTech(order, tech, data);
    if (!pay) continue;
    const mine = payoutsFor(data.payouts, tech.id, order.id);
    const paid = sumMoney(mine.map((payout) => payout.amount));
    const reimbursements = order.reimbursements.filter((item) => item.techId === tech.id && item.amount);
    rows.push({
      orderId: order.id,
      roNumber: order.roNumber,
      completedOn: order.completedOn,
      statusLine: statusLine(pay, mine),
      customerName: order.customerName,
      vehicle: order.vehicle,
      jobGroups: pay.jobNames.join("; "),
      reimbursementLine: reimbursements.length
        ? `Reimbursements: ${reimbursements.map((item) => `${item.label} ($${money(item.amount)})`).join("; ")}`
        : null,
      advanceLines: advanceLines(pay, mine),
      componentsKnown: pay.componentsKnown,
      hours: pay.hours,
      flat: pay.flat,
      commission: pay.commission,
      commissionLabel: `$${money(pay.commission)} (${percentLabel(pay.commissionRate)})`,
      trip: pay.trip,
      misc: pay.misc,
      total: pay.total,
      paid,
      remaining: remainingAmount(pay.total, paid),
    });
  }
  const hoursKnown = rows.every((row) => row.componentsKnown);
  const hours = roundHours(rows.reduce((sum, row) => sum + (row.componentsKnown ? row.hours : 0), 0));
  const flat = sumMoney(rows.filter((row) => row.componentsKnown).map((row) => row.flat));
  const commission = sumMoney(rows.filter((row) => row.componentsKnown).map((row) => row.commission));
  const trip = sumMoney(rows.filter((row) => row.componentsKnown).map((row) => row.trip));
  const misc = sumMoney(rows.filter((row) => row.componentsKnown).map((row) => row.misc));
  const total = sumMoney(rows.map((row) => row.total));
  const paid = sumMoney(rows.map((row) => row.paid));
  const rawRemaining = roundMoney(total - paid);
  const weekKey = startOfWeek(weekStart);
  const includedAdvance = sumMoney(
    data.payouts
      .filter(
        (payout) =>
          payout.techId === tech.id &&
          payout.includedInSettlement &&
          payout.kind === "advance" &&
          payout.weekOf === weekKey,
      )
      .map((payout) => payout.amount),
  );
  const settlementNote =
    includedAdvance > 0
      ? `Pay advance $${money(includedAdvance)} is included in the amount paid. Final payout $${money(roundMoney(total - includedAdvance))}.`
      : null;
  return {
    shopName: data.settings.shopName,
    techName: techDisplayName(tech),
    address: tech.address,
    payMethodLabel: METHOD_LABEL[tech.payMethod],
    weekStart: weekKey,
    hoursKnown,
    settlementNote,
    weekEnd,
    rows,
    hours,
    flat,
    commission,
    trip,
    misc,
    total,
    paid,
    remaining: Math.max(0, rawRemaining),
    overpaid: rawRemaining < 0 ? Math.abs(rawRemaining) : 0,
  };
}
