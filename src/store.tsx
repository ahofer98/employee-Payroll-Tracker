import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { lockOrderRates, scheduleLabel, techDisplayName } from "./calc";
import { uid } from "./id";
import { money, percentLabel, roundMoney } from "./money";
import type { ChangeLogEntry, PayrollData, Payout, RepairOrder, Settings, ShopRates, Tech, TrackingMove } from "./types";

const STORAGE_KEY = "payroll-data-v1";

export const defaultData = (): PayrollData => ({
  settings: {
    shopName: "Hofer's Mobile Mechanics LLC",
    localTrip: 15,
    extendedTrip: 35,
    mileageRate: 0.7,
    weekStartsOn: 1,
  },
  techs: [],
  orders: [],
  payouts: [],
  tracking: [],
  changelog: [],
});

function normalizeTech(tech: Tech, settings: Settings): Tech {
  const name = `${tech.firstName} ${tech.lastName}`.trim().toLowerCase();
  const named =
    name === "lonnie gonzales"
      ? { localTrip: 15, extendedTrip: 35, mileageRate: 0.7 }
      : name === "brandon hairrel" || name === "brandon hairell"
        ? { localTrip: 35, extendedTrip: 50, mileageRate: 0.7 }
        : { localTrip: settings.localTrip, extendedTrip: settings.extendedTrip, mileageRate: settings.mileageRate };
  return {
    ...tech,
    localTrip: tech.localTrip ?? named.localTrip,
    extendedTrip: tech.extendedTrip ?? named.extendedTrip,
    mileageRate: tech.mileageRate ?? named.mileageRate,
    paySchedule: tech.paySchedule === "daily" ? "daily" : "weekly",
  };
}

function normalize(value: Partial<PayrollData> | null | undefined): PayrollData {
  const base = defaultData();
  if (!value) return base;
  return {
    settings: { ...base.settings, ...value.settings, weekStartsOn: 1 },
    techs: (value.techs ?? []).map((tech) => normalizeTech(tech, { ...base.settings, ...value.settings })),
    orders: (value.orders ?? []).map((order) => {
      const settings = { ...base.settings, ...value.settings };
      const appliedShop: ShopRates = order.appliedShop ?? {
        localTrip: settings.localTrip,
        extendedTrip: settings.extendedTrip,
        mileageRate: settings.mileageRate,
      };
      const known = new Set((order.rateSnapshot ?? []).map((row) => row.techId));
      const techIds = [
        ...(order.lines ?? []).flatMap((line) =>
          line.shares?.length ? line.shares.map((share) => share.techId) : [line.techId],
        ),
        ...(order.reimbursements ?? []).map((item) => item.techId),
        order.travelTechId ?? "",
        ...(order.trips ?? []).map((trip) => trip.techId),
      ].filter(Boolean);
      const rateSnapshot = [...(order.rateSnapshot ?? [])];
      for (const techId of techIds) {
        if (known.has(techId)) continue;
        const tech = (value.techs ?? []).find((item) => item.id === techId);
        if (!tech) continue;
        known.add(techId);
        rateSnapshot.push({ techId, hourlyRate: tech.hourlyRate, commissionRate: tech.commissionRate });
      }
      return {
        ...order,
        additionalMiles: order.additionalMiles ?? 0,
        tripOverride: order.tripOverride ?? null,
        travelTechId: order.travelTechId ?? "",
        trips: order.trips?.length ? order.trips : undefined,
        reimbursements: order.reimbursements ?? [],
        rateSnapshot,
        appliedShop,
        sourceText: order.sourceText ?? "",
        lines: order.lines ?? [],
      };
    }),
    payouts: value.payouts ?? [],
    tracking: value.tracking ?? [],
    changelog: value.changelog ?? [],
  };
}

function sameNumber(left: number, right: number): boolean {
  return Math.abs(left - right) < 0.0001;
}

function shopChanges(before: Settings, after: Settings): ChangeLogEntry["changes"] {
  const changes: ChangeLogEntry["changes"] = [];
  if (before.shopName !== after.shopName) changes.push({ field: "Shop name", from: before.shopName, to: after.shopName });
  if (!sameNumber(before.localTrip, after.localTrip)) {
    changes.push({ field: "Local trip", from: `$${money(before.localTrip)}`, to: `$${money(after.localTrip)}` });
  }
  if (!sameNumber(before.extendedTrip, after.extendedTrip)) {
    changes.push({ field: "Extended trip", from: `$${money(before.extendedTrip)}`, to: `$${money(after.extendedTrip)}` });
  }
  if (!sameNumber(before.mileageRate, after.mileageRate)) {
    changes.push({ field: "Mileage rate", from: `$${money(before.mileageRate)}`, to: `$${money(after.mileageRate)}` });
  }
  return changes;
}

function techPayChanges(before: Tech, after: Tech): ChangeLogEntry["changes"] {
  const changes: ChangeLogEntry["changes"] = [];
  if (!sameNumber(before.hourlyRate, after.hourlyRate)) {
    changes.push({ field: "Pay per billable hour", from: `$${money(before.hourlyRate)}`, to: `$${money(after.hourlyRate)}` });
  }
  if (!sameNumber(before.commissionRate, after.commissionRate)) {
    changes.push({
      field: "Commission",
      from: percentLabel(before.commissionRate),
      to: percentLabel(after.commissionRate),
    });
  }
  if (!sameNumber(before.localTrip, after.localTrip)) {
    changes.push({ field: "Local service call", from: `$${money(before.localTrip)}`, to: `$${money(after.localTrip)}` });
  }
  if (!sameNumber(before.extendedTrip, after.extendedTrip)) {
    changes.push({
      field: "Extended service call",
      from: `$${money(before.extendedTrip)}`,
      to: `$${money(after.extendedTrip)}`,
    });
  }
  if (!sameNumber(before.mileageRate, after.mileageRate)) {
    changes.push({ field: "Mileage rate", from: `$${money(before.mileageRate)}`, to: `$${money(after.mileageRate)}` });
  }
  if (before.paySchedule !== after.paySchedule) {
    changes.push({
      field: "Pay schedule",
      from: scheduleLabel(before.paySchedule),
      to: scheduleLabel(after.paySchedule),
    });
  }
  return changes;
}

function consumeAdvanceRows(
  payouts: Payout[],
  techId: string,
  weekOf: string,
  dayOf: string | undefined,
  amount: number,
): Payout[] {
  let left = roundMoney(amount);
  if (left <= 0) return payouts;
  const next = payouts.map((payout) => ({ ...payout }));
  const ids = next
    .filter(
      (payout) =>
        payout.techId === techId &&
        payout.kind === "advance" &&
        !payout.orderId &&
        !payout.includedInSettlement &&
        payout.weekOf === weekOf &&
        (dayOf ? payout.dayOf === dayOf : !payout.dayOf),
    )
    .sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.id.localeCompare(b.id))
    .map((payout) => payout.id);
  for (const id of ids) {
    if (left <= 0) break;
    const row = next.find((payout) => payout.id === id);
    if (!row) continue;
    if (row.amount <= left + 0.001) {
      row.includedInSettlement = true;
      left = roundMoney(left - row.amount);
    } else {
      const used = left;
      next.push({ ...row, id: uid(), amount: roundMoney(row.amount - used), includedInSettlement: false });
      row.amount = used;
      row.includedInSettlement = true;
      left = 0;
    }
  }
  return next;
}

function logEntry(partial: Omit<ChangeLogEntry, "id" | "at">): ChangeLogEntry {
  return { ...partial, id: uid(), at: new Date().toISOString() };
}

type Store = {
  ready: boolean;
  saveError: string;
  data: PayrollData;
  saveTech: (tech: Tech) => void;
  removeTech: (techId: string) => string | null;
  saveOrder: (order: RepairOrder) => void;
  removeOrder: (orderId: string) => string | null;
  addPayouts: (payouts: Payout[]) => void;
  updatePayout: (payoutId: string, confirmation: string) => void;
  removePayout: (payoutId: string) => void;
  addTracking: (moves: Omit<TrackingMove, "id">[]) => void;
  consumeAdvances: (techId: string, weekOf: string, dayOf: string | undefined, amount: number) => void;
  saveSettings: (settings: Settings) => void;
  replaceData: (data: PayrollData) => void;
};

const StoreContext = createContext<Store | null>(null);

async function persist(data: PayrollData) {
  const body = JSON.stringify(data, null, 2);
  localStorage.setItem(STORAGE_KEY, body);
  const response = await fetch("/api/payroll", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body,
  });
  if (!response.ok) throw new Error("Could not write data/payroll.json");
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<PayrollData>(defaultData);
  const [ready, setReady] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const response = await fetch("/api/payroll");
        const json = response.ok ? ((await response.json()) as Partial<PayrollData>) : null;
        if (!cancel) setData(normalize(json));
      } catch {
        const cached = localStorage.getItem(STORAGE_KEY);
        if (!cancel) setData(cached ? normalize(JSON.parse(cached) as Partial<PayrollData>) : defaultData());
      } finally {
        if (!cancel) setReady(true);
      }
    })();
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      void persist(data).then(
        () => setSaveError(""),
        () => setSaveError("Changes are in this browser only. data/payroll.json did not update."),
      );
    }, 200);
    return () => clearTimeout(timer);
  }, [data, ready]);

  const store = useMemo<Store>(
    () => ({
      ready,
      saveError,
      data,
      saveTech: (tech) =>
        setData((current) => {
          const previous = current.techs.find((row) => row.id === tech.id);
          const changes = previous ? techPayChanges(previous, tech) : [];
          return {
            ...current,
            techs: previous ? current.techs.map((row) => (row.id === tech.id ? tech : row)) : [...current.techs, tech],
            changelog: changes.length
              ? [
                  logEntry({ area: "tech", techId: tech.id, subject: techDisplayName(tech), changes }),
                  ...current.changelog,
                ]
              : current.changelog,
          };
        }),
      removeTech: (techId) => {
        const used =
          data.orders.some((order) =>
            order.lines.some((line) =>
              line.shares?.length ? line.shares.some((share) => share.techId === techId) : line.techId === techId,
            ) ||
            order.reimbursements.some((item) => item.techId === techId) ||
            order.travelTechId === techId ||
            order.trips?.some((trip) => trip.techId === techId),
          ) || data.payouts.some((payout) => payout.techId === techId);
        if (used) return "This tech is on a repair order, so the profile stays. Mark them inactive instead.";
        setData((current) => ({ ...current, techs: current.techs.filter((tech) => tech.id !== techId) }));
        return null;
      },
      saveOrder: (order) =>
        setData((current) => {
          const previous = current.orders.find((row) => row.id === order.id);
          const locked = lockOrderRates(order, previous, current.techs, current.settings);
          return {
            ...current,
            orders: previous ? current.orders.map((row) => (row.id === order.id ? locked : row)) : [...current.orders, locked],
          };
        }),
      removeOrder: (orderId) => {
        if (data.payouts.some((payout) => payout.orderId === orderId)) {
          return "This RO has a recorded payment. Remove the payment before deleting the RO.";
        }
        setData((current) => ({ ...current, orders: current.orders.filter((order) => order.id !== orderId) }));
        return null;
      },
      addPayouts: (payouts) => setData((current) => ({ ...current, payouts: [...current.payouts, ...payouts] })),
      updatePayout: (payoutId, confirmation) =>
        setData((current) => ({
          ...current,
          payouts: current.payouts.map((payout) => (payout.id === payoutId ? { ...payout, confirmation } : payout)),
        })),
      removePayout: (payoutId) =>
        setData((current) => ({ ...current, payouts: current.payouts.filter((payout) => payout.id !== payoutId) })),
      addTracking: (moves) =>
        setData((current) => ({
          ...current,
          tracking: [
            ...current.tracking.filter(
              (row) => !moves.some((move) => move.techId === row.techId && move.orderId === row.orderId),
            ),
            ...moves.map((move) => ({ ...move, id: uid() })),
          ],
        })),
      consumeAdvances: (techId, weekOf, dayOf, amount) =>
        setData((current) => ({
          ...current,
          payouts: consumeAdvanceRows(current.payouts, techId, weekOf, dayOf, amount),
        })),
      saveSettings: (settings) =>
        setData((current) => {
          const changes = shopChanges(current.settings, settings);
          return {
            ...current,
            settings,
            changelog: changes.length
              ? [logEntry({ area: "shop", subject: settings.shopName, changes }), ...current.changelog]
              : current.changelog,
          };
        }),
      replaceData: (next) => setData(normalize(next)),
    }),
    [data, ready, saveError],
  );

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("Store missing");
  return store;
}
