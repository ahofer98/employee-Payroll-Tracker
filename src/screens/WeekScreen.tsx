import { useEffect } from "react";
import { buildStub, techDisplayName } from "../calc";
import { addDays, endOfWeek, shortDate, startOfWeek, todayIso, weekLabel } from "../dates";
import { money } from "../money";
import { useStore } from "../store";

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
  onOpenPayout: (techId: string, weekStart: string, kind: "daily" | "week" | "advance", orderId?: string) => void;
}) {
  const { data } = useStore();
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
          <p>Each tech gets a name, phone, email, hourly rate, and the commission percent used on their sections.</p>
        </div>
      ) : (
        techs.map((tech) => {
          const stub = buildStub(data, tech, weekStart);
          return (
            <article key={tech.id} className="card">
              <header className="card-head">
                <div>
                  <h2>
                    {techDisplayName(tech)} <span className="initials">{tech.initials}</span>
                  </h2>
                  <p>
                    {stub.hoursKnown ? `${stub.hours.toFixed(2)} hrs` : "Hours open"} · Owed ${money(stub.total)} · Paid $
                    {money(stub.paid)} · Left ${money(stub.remaining)}
                  </p>
                  {stub.settlementNote ? <p className="muted">{stub.settlementNote}</p> : null}
                </div>
                <div className="row-actions">
                  <button type="button" className="ghost" disabled={!stub.rows.length} onClick={() => onOpenStub(tech.id, weekStart)}>
                    Review stub
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    disabled={stub.remaining <= 0}
                    onClick={() => onOpenPayout(tech.id, weekStart, "advance")}
                  >
                    Advance
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={stub.remaining <= 0}
                    onClick={() => onOpenPayout(tech.id, weekStart, "week")}
                  >
                    Pay out
                  </button>
                </div>
              </header>
              {stub.rows.length === 0 ? (
                <p className="muted">No repair orders this week.</p>
              ) : (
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
                    {stub.rows.map((row) => {
                      return (
                        <tr key={row.orderId} id={`ro-${row.orderId}`}>
                          <td>#{row.roNumber}</td>
                          <td>{row.completedOn ? shortDate(row.completedOn) : "—"}</td>
                          <td>{row.customerName}</td>
                          <td>{row.componentsKnown ? row.hours.toFixed(2) : "—"}</td>
                          <td>${money(row.total)}</td>
                          <td>${money(row.remaining)}</td>
                          <td className="row-actions">
                            <button type="button" className="ghost" onClick={() => onOpenOrder(row.orderId)}>
                              Edit
                            </button>
                            <button
                              type="button"
                              className="ghost"
                              disabled={row.remaining <= 0.009}
                              onClick={() => onOpenPayout(tech.id, weekStart, "advance", row.orderId)}
                            >
                              Advance
                            </button>
                            <button
                              type="button"
                              className="ghost"
                              disabled={row.remaining <= 0.009}
                              onClick={() => onOpenPayout(tech.id, weekStart, "daily", row.orderId)}
                            >
                              Pay RO
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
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
