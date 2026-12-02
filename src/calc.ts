import { endOfWeek, startOfWeek, weekNumber } from "./dates";
import { money, percentLabel, roundHours, roundMoney, sumMoney } from "./money";
import {
  METHOD_LABEL,
  type PayrollData,
  type Payout,
  type OrderTrip,
  type JobLine,
  type RepairOrder,
  type Settings,
  type ShopRates,
  type Tech,
  type TrackingMove,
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
  openAdvance: number;
  checkDue: number;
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

export function assignedTechIds(line: JobLine): string[] {
  if (line.shares?.length) return line.shares.map((share) => share.techId).filter(Boolean);
  return line.techId ? [line.techId] : [];
}

function techIdsOnLines(order: RepairOrder): string[] {
  return [...new Set(order.lines.flatMap((line) => assignedTechIds(line)))];
}

export type LinePortion = {
  techId: string;
  percent: number;
  earnableHours: number;
  laborAmount: number;
};

function allocateByPercent(total: number, percents: number[]): number[] {
  const totalCents = Math.round((total + Number.EPSILON) * 100);
  const parts = percents.map((percent) => Math.round((totalCents * percent) / 100));
  const percentSum = percents.reduce((sum, percent) => sum + percent, 0);
  if (parts.length && Math.abs(percentSum - 100) < 0.001) {
    parts[parts.length - 1] += totalCents - parts.reduce((sum, part) => sum + part, 0);
  }
  return parts.map((cents) => cents / 100);
}

/** Percent of the section's billed hours and labor. Commission uses that labor share. */
export function linePortions(line: JobLine): LinePortion[] {
  if (!line.shares?.length) {
    return line.techId
      ? [{ techId: line.techId, percent: 100, earnableHours: line.earnableHours, laborAmount: line.laborAmount }]
      : [];
  }
  const hours = allocateByPercent(line.billedHours, line.shares.map((share) => share.percent));
  const labor = allocateByPercent(line.laborAmount, line.shares.map((share) => share.percent));
  return line.shares.map((share, index) => ({
    techId: share.techId,
    percent: share.percent,
    earnableHours: hours[index] ?? 0,
    laborAmount: labor[index] ?? 0,
  }));
}

export function effectiveTravelTech(order: RepairOrder): string {
  if (order.travelTechId) return order.travelTechId;
  const ids = techIdsOnLines(order);
  return ids.length === 1 ? ids[0] : "";
}

export function resolveRates(order: RepairOrder, tech: Tech): { hourlyRate: number; commissionRate: number } {
  const snap = order.rateSnapshot.find((row) => row.techId === tech.id);
  if (snap) return { hourlyRate: snap.hourlyRate, commissionRate: snap.commissionRate };
  return { hourlyRate: tech.hourlyRate, commissionRate: tech.commissionRate };
}

export function tripRatesFor(order: RepairOrder, tech: Tech | undefined, settings: Settings): ShopRates {
  const snap = tech ? order.rateSnapshot.find((row) => row.techId === tech.id) : undefined;
  if (snap && snap.localTrip != null && snap.extendedTrip != null && snap.mileageRate != null) {
    return { localTrip: snap.localTrip, extendedTrip: snap.extendedTrip, mileageRate: snap.mileageRate };
  }
  if (order.appliedShop && snap) return order.appliedShop;
  if (tech) return { localTrip: tech.localTrip, extendedTrip: tech.extendedTrip, mileageRate: tech.mileageRate };
  return (
    order.appliedShop ?? {
      localTrip: settings.localTrip,
      extendedTrip: settings.extendedTrip,
      mileageRate: settings.mileageRate,
    }
  );
}

export function scheduleLabel(mode: "weekly" | "daily"): string {
  return mode === "weekly" ? "Full time (weekly)" : "Part time (daily)";
}

export function trackingMode(order: RepairOrder, techId: string, tracking: TrackingMove[]): "weekly" | "daily" {
  const move = tracking.find((row) => row.techId === techId && row.orderId === order.id);
  if (move?.mode === "weekly") return "weekly";
  const snap = order.rateSnapshot.find((row) => row.techId === techId);
  return snap?.paySchedule === "daily" ? "daily" : "weekly";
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
      ...order.lines.flatMap((line) => assignedTechIds(line)),
      ...order.reimbursements.map((item) => item.techId),
      order.travelTechId,
      ...(order.trips ?? []).map((trip) => trip.techId),
    ].filter(Boolean),
  );
  for (const techId of techIds) {
    if (rateSnapshot.some((row) => row.techId === techId)) continue;
    const tech = techs.find((item) => item.id === techId);
    if (!tech) continue;
    rateSnapshot.push({
      techId,
      hourlyRate: tech.hourlyRate,
      commissionRate: tech.commissionRate,
      localTrip: tech.localTrip,
      extendedTrip: tech.extendedTrip,
      mileageRate: tech.mileageRate,
      paySchedule: tech.paySchedule,
    });
  }
  return { ...order, appliedShop, rateSnapshot };
}

function quoteTrip(
  order: RepairOrder,
  settings: Settings,
  trip: Pick<OrderTrip, "travelKind" | "additionalMiles" | "tripOverride">,
  tech: Tech | undefined,
): number {
  if (trip.tripOverride != null) return roundMoney(trip.tripOverride);
  const rates = tripRatesFor(order, tech, settings);
  const base = trip.travelKind === "extended" ? rates.extendedTrip : rates.localTrip;
  return roundMoney(base + (trip.additionalMiles || 0) * rates.mileageRate);
}

function tripPayee(order: RepairOrder, trip: OrderTrip, primary: boolean): string {
  if (trip.techId) return trip.techId;
  if (!primary) return "";
  const ids = techIdsOnLines(order);
  return ids.length === 1 ? ids[0] : "";
}

export function tripDollars(order: RepairOrder, settings: Settings, tech: Tech): number {
  if (order.trips?.length) {
    return sumMoney(
      order.trips
        .filter((trip, index) => tripPayee(order, trip, index === 0) === tech.id)
        .map((trip) => quoteTrip(order, settings, trip, tech)),
    );
  }
  if (effectiveTravelTech(order) !== tech.id) return 0;
  return quoteTrip(order, settings, order, tech);
}

export function payForTech(order: RepairOrder, tech: Tech, data: Pick<PayrollData, "settings" | "payouts">): TechRoPay | null {
  const rates = resolveRates(order, tech);
  const portions = order.lines.flatMap((line) =>
    linePortions(line)
      .filter((portion) => portion.techId === tech.id)
      .map((portion) => ({ ...portion, name: line.name })),
  );
  const lines = portions;
  const hours = roundHours(lines.reduce((sum, line) => sum + line.earnableHours, 0));
  const flat = roundMoney(hours * rates.hourlyRate);
  // Commission is the tech's rate times their allocated labor, not the whole section.
  const commission = sumMoney(lines.map((line) => roundMoney(line.laborAmount * rates.commissionRate)));
  const trip = tripDollars(order, data.settings, tech);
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
  if (order.lines.some((line) => assignedTechIds(line).includes(techId))) return true;
  if (order.reimbursements.some((item) => item.techId === techId)) return true;
  if (order.trips?.length) {
    return order.trips.some((trip, index) => tripPayee(order, trip, index === 0) === techId);
  }
  return effectiveTravelTech(order) === techId;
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

function confirmationTag(confirmation: string): string {
  const number = confirmation.trim();
  return number ? `, confirmation ${number}` : "";
}

function statusLine(pay: TechRoPay, payouts: Payout[]): string {
  const paid = sumMoney(payouts.map((payout) => payout.amount));
  const remaining = roundMoney(pay.total - paid);
  if (paid <= 0 || remaining > 0.009) return "Unpaid";
  const closing = [...payouts].reverse().find((payout) => payout.kind !== "advance") ?? payouts[payouts.length - 1];
  const method = `${METHOD_LABEL[closing.method]}${confirmationTag(closing.confirmation)}`;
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
    const base = `Pay advance $${money(payout.amount)} (${payout.paidOn} ${method} $${money(payout.amount)}${confirmationTag(payout.confirmation)})`;
    const last = index === advances.length - 1;
    return last && remaining > 0 ? `${base}. Still owed $${money(remaining)}` : base;
  });
}

function confirmationClause(payouts: Payout[]): string {
  const numbers = [...new Set(payouts.map((payout) => payout.confirmation.trim()).filter(Boolean))];
  return numbers.length ? ` (confirmation ${numbers.join(", ")})` : "";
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
  const includedAdvances = data.payouts.filter(
    (payout) =>
      payout.techId === tech.id &&
      payout.includedInSettlement &&
      payout.kind === "advance" &&
      payout.weekOf === weekKey,
  );
  const openAdvances = data.payouts.filter(
    (payout) =>
      payout.techId === tech.id &&
      payout.kind === "advance" &&
      !payout.orderId &&
      !payout.includedInSettlement &&
      payout.weekOf === weekKey,
  );
  const includedAdvance = sumMoney(includedAdvances.map((payout) => payout.amount));
  const openAdvance = sumMoney(openAdvances.map((payout) => payout.amount));
  const checkDue = Math.max(0, roundMoney(rawRemaining - openAdvance));
  const settlementNote =
    includedAdvance > 0
      ? `Pay advance $${money(includedAdvance)}${confirmationClause(includedAdvances)} is included in the amount paid. Final payout $${money(roundMoney(total - includedAdvance))}.`
      : openAdvance > 0
        ? `Pay advance $${money(openAdvance)}${confirmationClause(openAdvances)} will be deducted from the payout. Check due $${money(checkDue)}.`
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
    openAdvance,
    checkDue,
  };
}

export function weeklyOrdersFor(data: PayrollData, tech: Tech, weekStart: string): RepairOrder[] {
  const tracking = data.tracking ?? [];
  const weekKey = startOfWeek(weekStart);
  const chosen = ordersInWeek(data.orders, weekKey).filter(
    (order) => techOnOrder(order, tech.id) && trackingMode(order, tech.id, tracking) === "weekly",
  );
  const seen = new Set(chosen.map((order) => order.id));
  for (const move of tracking) {
    if (move.techId !== tech.id || move.mode !== "weekly" || move.weekOf !== weekKey || seen.has(move.orderId)) continue;
    const order = data.orders.find((item) => item.id === move.orderId);
    if (!order || !techOnOrder(order, tech.id)) continue;
    seen.add(order.id);
    chosen.push(order);
  }
  return chosen.sort(compareOrders);
}

export function dailyOrdersFor(data: PayrollData, tech: Tech, weekStart: string): RepairOrder[] {
  const tracking = data.tracking ?? [];
  return ordersInWeek(data.orders, weekStart).filter(
    (order) => techOnOrder(order, tech.id) && trackingMode(order, tech.id, tracking) === "daily",
  );
}

export function openDailyOrders(data: PayrollData, tech: Tech): { order: RepairOrder; remaining: number }[] {
  const tracking = data.tracking ?? [];
  return data.orders.flatMap((order) => {
    if (!techOnOrder(order, tech.id) || trackingMode(order, tech.id, tracking) !== "daily") return [];
    const pay = payForTech(order, tech, data);
    if (!pay) return [];
    const remaining = remainingAmount(pay.total, paidAmount(data.payouts, tech.id, order.id));
    return remaining > 0.009 ? [{ order, remaining }] : [];
  });
}

export function trackAdvances(payouts: Payout[], techId: string, weekOf: string, dayOf?: string): Payout[] {
  return payouts
    .filter((payout) => {
      if (payout.techId !== techId || payout.kind !== "advance" || payout.orderId) return false;
      if (payout.weekOf !== weekOf) return false;
      return dayOf ? payout.dayOf === dayOf : !payout.dayOf;
    })
    .slice()
    .sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.id.localeCompare(b.id));
}
