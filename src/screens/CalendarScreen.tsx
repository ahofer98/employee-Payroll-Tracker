import { useMemo, useState } from "react";
import { effectiveTravelTech, techDisplayName } from "../calc";
import { addDays, monthCells, monthLabel, parseDate, startOfWeek, todayIso } from "../dates";
import { useStore } from "../store";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CalendarScreen({
  onOpenWeek,
  onOpenOrder,
}: {
  onOpenWeek: (iso: string) => void;
  onOpenOrder: (id: string) => void;
}) {
  const { data } = useStore();
  const today = todayIso();
  const initial = parseDate(today);
  const [year, setYear] = useState(initial.getFullYear());
  const [month, setMonth] = useState(initial.getMonth());
  const cells = monthCells(year, month);
  const thisWeek = startOfWeek(today);
  const lastWeek = addDays(thisWeek, -7);
  const byDay = useMemo(() => {
    const map = new Map<string, { id: string; label: string }[]>();
    for (const order of data.orders) {
      if (!order.completedOn) continue;
      const initials = [
        ...new Set(
          order.lines
            .map((line) => line.techId)
            .concat(order.reimbursements.map((item) => item.techId), effectiveTravelTech(order))
            .filter(Boolean)
            .map((techId) => data.techs.find((tech) => tech.id === techId)?.initials || ""),
        ),
      ].filter(Boolean);
      const entry = { id: order.id, label: `${order.roNumber} ${initials.join("/")}` };
      const list = map.get(order.completedOn) ?? [];
      list.push(entry);
      map.set(order.completedOn, list);
    }
    return map;
  }, [data.orders, data.techs]);

  function shift(delta: number) {
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Calendar</h1>
          <p>Repair orders sit on the day they were completed, with the tech initials.</p>
        </div>
        <div className="row-actions">
          <button type="button" className="ghost" onClick={() => shift(-1)}>
            Previous
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              const now = parseDate(today);
              setYear(now.getFullYear());
              setMonth(now.getMonth());
            }}
          >
            Today
          </button>
          <button type="button" className="ghost" onClick={() => shift(1)}>
            Next
          </button>
        </div>
      </div>
      <div className="legend">
        <span className="swatch this" /> This week
        <span className="swatch last" /> Last week
      </div>
      <h2>{monthLabel(year, month)}</h2>
      <div className="cal">
        {WEEKDAYS.map((day) => (
          <div key={day} className="cal-head">
            {day}
          </div>
        ))}
        {cells.map((cell) => {
          const week = startOfWeek(cell.iso);
          const items = byDay.get(cell.iso) ?? [];
          return (
            <div
              key={cell.iso}
              className={`day${cell.inMonth ? "" : " out"}${week === thisWeek ? " this-week" : ""}${week === lastWeek ? " last-week" : ""}${cell.iso === today ? " today" : ""}`}
            >
              <button type="button" className="day-num" onClick={() => onOpenWeek(cell.iso)}>
                {Number(cell.iso.slice(8))}
              </button>
              {items.slice(0, 4).map((item) => (
                <button key={item.id} type="button" className="chip" onClick={() => onOpenOrder(item.id)}>
                  {item.label}
                </button>
              ))}
              {items.length > 4 ? <span className="muted">+{items.length - 4}</span> : null}
            </div>
          );
        })}
      </div>
      <p className="muted">Click a date to open that week. Click an RO to edit it. Techs: {data.techs.map(techDisplayName).join(", ") || "none yet"}.</p>
    </section>
  );
}
