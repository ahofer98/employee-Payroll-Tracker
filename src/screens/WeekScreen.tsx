import { useEffect } from "react";
import {
  buildStub,
  dailyOrdersFor,
  paidAmount,
  payForTech,
  remainingAmount,
  scheduleLabel,
  techDisplayName,
  trackAdvances,
  weeklyOrdersFor,
} from "../calc";
import { addDays, endOfWeek, shortDate, startOfWeek, todayIso, weekLabel } from "../dates";
import { money, roundMoney, sumMoney } from "../money";
import { useStore } from "../store";
import type { PayrollData, Payout, RepairOrder, Tech } from "../types";

export type PayoutRequest = {
  techId: string;
  weekStart: string;
  kind: "daily" | "week" | "advance";
  orderId?: string;
  day?: string;
  orderIds: string[];
};

type PayRow = {
  order: RepairOrder;
  hours: number;
  total: number;
  remaining: number;
  known: boolean;
};

function rowsFor(data: PayrollData, tech: Tech, orders: RepairOrder[]): PayRow[] {
  return orders.flatMap((order) => {
    const pay = payForTech(order, tech, data);
    if (!pay) return [];
    return [
      {
        order,
        hours: pay.hours,
        total: pay.total,
        remaining: remainingAmount(pay.total, paidAmount(data.payouts, tech.id, order.id)),
        known: pay.componentsKnown,
      },
    ];
  });
}

function AdvanceList({
  advances,
  orders,
  onRemove,
}: {
  advances: Payout[];
  orders: RepairOrder[];
  onRemove: (id: string) => void;
}) {
  if (!advances.length) return <p className="muted">No advances on this pay yet.</p>;
  return (
    <ul className="pay-list">
      {advances.map((payout) => {
        const order = orders.find((item) => item.id === payout.orderId);
        return (
          <li key={payout.id}>
            <span>
              ${money(payout.amount)} on {shortDate(payout.paidOn)}
              {order ? ` · RO #${order.roNumber}` : ""}
              {payout.includedInSettlement ? " · deducted" : " · open"}
            </span>
            {!payout.includedInSettlement ? (
              <button type="button" className="ghost danger" onClick={() => onRemove(payout.id)}>
                Remove
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function WeekScreen({
  anchor,
  focusOrderId,
  onAnchor,
  onOpenOrder,
  onOpenStub,
  onOpenPayout,
}: {
  anchor: string;
  focusOrderId?: string;
  onAnchor: (iso: string) => void;
  onOpenOrder: (id?: string) => void;
  onOpenStub: (techId: string, weekStart: string) => void;
  onOpenPayout: (request: PayoutRequest) => void;
}) {
  const { data, removePayout } = useStore();
  const weekStart = startOfWeek(anchor);
  const thisWeek = startOfWeek(todayIso());
  const techs = data.techs
    .filter((tech) => tech.active || buildStub(data, tech, weekStart).rows.length > 0)
    .slice()
    .sort((a, b) => techDisplayName(a).localeCompare(techDisplayName(b)));

  useEffect(() => {
    if (!focusOrderId) return;
    document.getElementById(`ro-${focusOrderId}`)?.scrollIntoView({ block: "center" });
  }, [focusOrderId, weekStart]);

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Week</h1>
          <p>{weekLabel(weekStart)}</p>
        </div>
        <div className="row-actions">
          <button type="button" className="ghost" onClick={() => onAnchor(addDays(weekStart, -7))}>
            Previous
          </button>
          <button type="button" className={weekStart === thisWeek ? "primary" : "ghost"} onClick={() => onAnchor(todayIso())}>
            This week
          </button>
          <button type="button" className="ghost" onClick={() => onAnchor(addDays(thisWeek, -7))}>
            Last week
          </button>
          <button type="button" className="ghost" onClick={() => onAnchor(addDays(weekStart, 7))}>
            Next
          </button>
          <button type="button" className="primary" onClick={() => onOpenOrder()}>
            New RO
          </button>
        </div>
      </div>
      {techs.length === 0 ? (
        <div className="empty">
          <h2>Add a technician first</h2>
          <p>Each tech gets a name, hourly rate, commission, trip rates, and either weekly or daily pay.</p>
        </div>
      ) : (
        techs.map((tech) => {
          const stub = buildStub(data, tech, weekStart);
          const weeklyRows = rowsFor(data, tech, weeklyOrdersFor(data, tech, weekStart));
          const dailyOrders = dailyOrdersFor(data, tech, weekStart);
          const dailyRows = rowsFor(data, tech, dailyOrders);
          const days = [...new Set(dailyOrders.map((order) => order.completedOn || order.historyWeek || weekStart))].sort();
          const weekAdvanceRows = trackAdvances(data.payouts, tech.id, weekStart);
          const perRoAdvances = data.payouts.filter(
            (payout) =>
              payout.techId === tech.id &&
              payout.kind === "advance" &&
              payout.orderId &&
              weeklyRows.some((row) => row.order.id === payout.orderId),
          );
          const weeklyAdvances = [...weekAdvanceRows, ...perRoAdvances];
          const openWeekAdvance = sumMoney(weekAdvanceRows.filter((row) => !row.includedInSettlement).map((row) => row.amount));
          const weeklyLeft = sumMoney(weeklyRows.map((row) => row.remaining));
          const weeklyCheck = Math.max(0, roundMoney(weeklyLeft - openWeekAdvance));
          const showWeekly = tech.paySchedule === "weekly" || weeklyRows.length > 0 || weekAdvanceRows.length > 0;
          const showDaily = tech.paySchedule === "daily" || dailyRows.length > 0;
          return (
            <article key={tech.id} className="card">
              <header className="card-head">
                <div>
                  <h2>
                    {techDisplayName(tech)} <span className="initials">{tech.initials}</span>
                  </h2>
                  <p>
                    {scheduleLabel(tech.paySchedule)} · {stub.hoursKnown ? `${stub.hours.toFixed(2)} hrs` : "Hours open"} · Owed $
                    {money(stub.total)} · Paid ${money(stub.paid)} · Left ${money(stub.remaining)}
                  </p>
                  {stub.settlementNote ? <p className="muted">{stub.settlementNote}</p> : null}
                </div>
                <div className="row-actions">
                  <button type="button" className="ghost" disabled={!stub.rows.length} onClick={() => onOpenStub(tech.id, weekStart)}>
                    Review stub
                  </button>
                </div>
              </header>
              {showWeekly ? (
                <section className="track">
                  <div className="track-head">
                    <div>
                      <h3>Weekly pay</h3>
                      <p className="muted">
                        Left ${money(weeklyLeft)}
                        {openWeekAdvance > 0 ? ` · Advances $${money(openWeekAdvance)} · Check $${money(weeklyCheck)}` : ""}
                      </p>
                    </div>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="ghost"
                        onClick={() =>
                          onOpenPayout({ techId: tech.id, weekStart, kind: "advance", orderIds: [] })
                        }
                      >
                        Advance
                      </button>
                      <button
                        type="button"
                        className="primary"
                        disabled={weeklyCheck <= 0.009 && weeklyLeft <= 0.009}
                        onClick={() =>
                          onOpenPayout({
                            techId: tech.id,
                            weekStart,
                            kind: "week",
                            orderIds: weeklyRows.filter((row) => row.remaining > 0.009).map((row) => row.order.id),
                          })
                        }
                      >
                        Pay week
                      </button>
                    </div>
                  </div>
                  <h4>Advances</h4>
                  <AdvanceList
                    advances={weeklyAdvances}
                    orders={data.orders}
                    onRemove={(id) => removePayout(id)}
                  />
                  {weeklyRows.length === 0 ? (
                    <p className="muted">No weekly repair orders in this pay.</p>
                  ) : (
                    <OrderTable rows={weeklyRows} onOpenOrder={onOpenOrder} />
                  )}
                </section>
              ) : null}
              {showDaily ? (
                <section className="track">
                  <h3>Daily pay</h3>
                  {days.length === 0 ? <p className="muted">No daily repair orders in this week.</p> : null}
                  {days.map((day) => {
                    const dayOrders = dailyRows.filter((row) => (row.order.completedOn || row.order.historyWeek || weekStart) === day);
                    const dayAdvanceRows = [
                      ...trackAdvances(data.payouts, tech.id, weekStart, day),
                      ...data.payouts.filter(
                        (payout) =>
                          payout.techId === tech.id &&
                          payout.kind === "advance" &&
                          payout.orderId &&
                          dayOrders.some((row) => row.order.id === payout.orderId),
                      ),
                    ];
                    const openDayAdvance = sumMoney(
                      trackAdvances(data.payouts, tech.id, weekStart, day)
                        .filter((row) => !row.includedInSettlement)
                        .map((row) => row.amount),
                    );
                    const dayLeft = sumMoney(dayOrders.map((row) => row.remaining));
                    const dayCheck = Math.max(0, roundMoney(dayLeft - openDayAdvance));
                    return (
                      <div key={day} className="day-block">
                        <div className="track-head">
                          <div>
                            <h4>{shortDate(day)}</h4>
                            <p className="muted">
                              Left ${money(dayLeft)}
                              {openDayAdvance > 0 ? ` · Advances $${money(openDayAdvance)} · Check $${money(dayCheck)}` : ""}
                            </p>
                          </div>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="ghost"
                              onClick={() =>
                                onOpenPayout({
                                  techId: tech.id,
                                  weekStart,
                                  kind: "advance",
                                  day,
                                  orderIds: [],
                                })
                              }
                            >
                              Advance
                            </button>
                            <button
                              type="button"
                              className="primary"
                              disabled={dayCheck <= 0.009 && dayLeft <= 0.009}
                              onClick={() =>
                                onOpenPayout({
                                  techId: tech.id,
                                  weekStart,
                                  kind: "daily",
                                  day,
                                  orderIds: dayOrders.filter((row) => row.remaining > 0.009).map((row) => row.order.id),
                                })
                              }
                            >
                              Pay day
                            </button>
                          </div>
                        </div>
                        <AdvanceList advances={dayAdvanceRows} orders={data.orders} onRemove={(id) => removePayout(id)} />
                        <OrderTable
                          rows={dayOrders}
                          onOpenOrder={onOpenOrder}
                          onPay={(orderId) =>
                            onOpenPayout({
                              techId: tech.id,
                              weekStart,
                              kind: "daily",
                              day,
                              orderId,
                              orderIds: [orderId],
                            })
                          }
                        />
                      </div>
                    );
                  })}
                </section>
              ) : null}
              <p className="muted week-range">
                {weekStart} through {endOfWeek(weekStart)}
              </p>
            </article>
          );
        })
      )}
    </section>
  );
}

function OrderTable({
  rows,
  onOpenOrder,
  onPay,
}: {
  rows: PayRow[];
  onOpenOrder: (id?: string) => void;
  onPay?: (orderId: string) => void;
}) {
  if (!rows.length) return null;
  return (
    <table className="grid">
      <thead>
        <tr>
          <th>RO</th>
          <th>Completed</th>
          <th>Customer</th>
          <th>Hours</th>
          <th>Total</th>
          <th>Left</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.order.id} id={`ro-${row.order.id}`}>
            <td>#{row.order.roNumber}</td>
            <td>{row.order.completedOn ? shortDate(row.order.completedOn) : "—"}</td>
            <td>{row.order.customerName}</td>
            <td>{row.known ? row.hours.toFixed(2) : "—"}</td>
            <td>${money(row.total)}</td>
            <td>${money(row.remaining)}</td>
            <td className="row-actions">
              <button type="button" className="ghost" onClick={() => onOpenOrder(row.order.id)}>
                Edit
              </button>
              {onPay ? (
                <button
                  type="button"
                  className="ghost"
                  disabled={row.remaining <= 0.009}
                  onClick={() => onPay(row.order.id)}
                >
                  Pay RO
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
