import { useMemo, useState } from "react";
import { buildStub, makeInitials, techDisplayName } from "../calc";
import { ChangeList } from "../components/ChangeList";
import { addDays, startOfWeek, todayIso, weekLabel } from "../dates";
import { uid } from "../id";
import { money, roundHours, sumMoney } from "../money";
import { useStore } from "../store";
import { PAY_METHODS, type PayMethod, type Tech } from "../types";

function blankTech(): Tech {
  const today = todayIso();
  return {
    id: uid(),
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    address: "",
    hourlyRate: 25,
    commissionRate: 0.05,
    payMethod: "zelle",
    initials: "",
    active: true,
    startedOn: today,
  };
}

export function TechsScreen({ onOpenWeek }: { onOpenWeek: (iso: string) => void }) {
  const { data, saveTech, removeTech } = useStore();
  const [editing, setEditing] = useState<Tech | null>(null);
  const [autoInitials, setAutoInitials] = useState(true);
  const [error, setError] = useState("");

  function open(tech: Tech | null) {
    if (!tech) {
      setEditing(blankTech());
      setAutoInitials(true);
    } else {
      setEditing(tech);
      setAutoInitials(tech.initials === makeInitials(tech.firstName, tech.lastName));
    }
    setError("");
  }

  function update(patch: Partial<Tech>) {
    setEditing((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      if (autoInitials && (patch.firstName != null || patch.lastName != null)) {
        next.initials = makeInitials(next.firstName, next.lastName);
      }
      return next;
    });
  }

  function save() {
    if (!editing) return;
    if (!editing.firstName.trim() || !editing.lastName.trim()) {
      setError("First and last name are required.");
      return;
    }
    saveTech({
      ...editing,
      firstName: editing.firstName.trim(),
      lastName: editing.lastName.trim(),
      initials: (editing.initials || makeInitials(editing.firstName, editing.lastName)).toUpperCase(),
      phone: editing.phone.trim(),
      email: editing.email.trim(),
      address: editing.address.trim(),
    });
    setEditing(null);
  }

  const history = useMemo(() => {
    if (!editing || !data.techs.some((tech) => tech.id === editing.id)) return [];
    const dates = data.orders
      .filter((order) => order.lines.some((line) => line.techId === editing.id))
      .flatMap((order) => [order.completedOn, order.historyWeek ?? ""].filter(Boolean));
    if (!dates.length) return [];
    const first = startOfWeek(dates.slice().sort()[0]);
    const weeks: string[] = [];
    for (let cursor = startOfWeek(todayIso()); cursor >= first; cursor = addDays(cursor, -7)) weeks.push(cursor);
    return weeks
      .map((weekStart) => ({ weekStart, stub: buildStub(data, editing, weekStart) }))
      .filter((week) => week.stub.rows.length > 0);
  }, [data, editing]);

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Technicians</h1>
          <p>Pay rate and commission apply to repair orders added after you save. Orders already on file keep the rate they were created with.</p>
        </div>
        <button type="button" className="primary" onClick={() => open(null)}>
          New tech
        </button>
      </div>
      <div className="split">
        <ul className="tech-list">
          {data.techs.length === 0 ? <li className="muted">No technicians yet.</li> : null}
          {data.techs
            .slice()
            .sort((a, b) => techDisplayName(a).localeCompare(techDisplayName(b)))
            .map((tech) => (
              <li key={tech.id}>
                <button type="button" className={editing?.id === tech.id ? "tech-button on" : "tech-button"} onClick={() => open(tech)}>
                  <strong>
                    {techDisplayName(tech)} <span className="initials">{tech.initials}</span>
                  </strong>
                  <small>
                    ${money(tech.hourlyRate)} / hr · {(tech.commissionRate * 100).toFixed(1).replace(/\.0$/, "")}% ·{" "}
                    {tech.active ? "Active" : "Inactive"}
                  </small>
                </button>
              </li>
            ))}
        </ul>
        {editing ? (
          <form
            className="card form"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <div className="form-grid">
              <label>
                First name
                <input value={editing.firstName} onChange={(event) => update({ firstName: event.target.value })} />
              </label>
              <label>
                Last name
                <input value={editing.lastName} onChange={(event) => update({ lastName: event.target.value })} />
              </label>
              <label>
                Initials
                <input
                  value={editing.initials}
                  onChange={(event) => {
                    setAutoInitials(false);
                    update({ initials: event.target.value.toUpperCase() });
                  }}
                />
              </label>
              <label>
                Contact number
                <input value={editing.phone} onChange={(event) => update({ phone: event.target.value })} />
              </label>
              <label>
                Email
                <input type="email" value={editing.email} onChange={(event) => update({ email: event.target.value })} />
              </label>
              <label>
                Started
                <input type="date" value={editing.startedOn} onChange={(event) => update({ startedOn: event.target.value })} />
              </label>
              <label className="span-2">
                Address on the stub
                <input value={editing.address} onChange={(event) => update({ address: event.target.value })} />
              </label>
              <label>
                Pay per billable hour
                <input
                  inputMode="decimal"
                  value={String(editing.hourlyRate)}
                  onChange={(event) => update({ hourlyRate: Number(event.target.value) || 0 })}
                />
              </label>
              <label>
                Commission %
                <input
                  inputMode="decimal"
                  value={String(Math.round(editing.commissionRate * 1000) / 10)}
                  onChange={(event) => update({ commissionRate: (Number(event.target.value) || 0) / 100 })}
                />
              </label>
              <label>
                Usual pay method
                <select value={editing.payMethod} onChange={(event) => update({ payMethod: event.target.value as PayMethod })}>
                  {PAY_METHODS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="check">
                <input type="checkbox" checked={editing.active} onChange={(event) => update({ active: event.target.checked })} />
                <span>Active</span>
              </label>
            </div>
            {error ? <p className="error">{error}</p> : null}
            <div className="row-actions">
              <button type="submit" className="primary">
                Save tech
              </button>
              <button
                type="button"
                className="ghost danger"
                onClick={() => {
                  const message = removeTech(editing.id);
                  setError(message ?? "");
                  if (!message) setEditing(null);
                }}
              >
                Delete
              </button>
            </div>
            <h3>Rate changes</h3>
            <ChangeList entries={(data.changelog ?? []).filter((entry) => entry.techId === editing.id)} />
            {history.length > 0 ? (
              <>
                <h3>Weeks on record</h3>
                <table className="grid">
                  <thead>
                    <tr>
                      <th>Week</th>
                      <th>Hours</th>
                      <th>Total</th>
                      <th>Paid</th>
                      <th>Left</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map(({ weekStart, stub }) => (
                      <tr key={weekStart}>
                        <td>{weekLabel(weekStart)}</td>
                        <td>{stub.hoursKnown ? stub.hours.toFixed(2) : "—"}</td>
                        <td>${money(stub.total)}</td>
                        <td>${money(stub.paid)}</td>
                        <td>${money(stub.remaining)}</td>
                        <td>
                          <button type="button" className="ghost" onClick={() => onOpenWeek(weekStart)}>
                            Open
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Year to date</th>
                      <td>
                        {history.every(({ stub }) => stub.hoursKnown)
                          ? roundHours(history.reduce((sum, { stub }) => sum + stub.hours, 0)).toFixed(2)
                          : `${roundHours(history.reduce((sum, { stub }) => sum + (stub.hoursKnown ? stub.hours : 0), 0)).toFixed(2)} + open`}
                      </td>
                      <td>${money(sumMoney(history.map(({ stub }) => stub.total)))}</td>
                      <td>${money(sumMoney(history.map(({ stub }) => stub.paid)))}</td>
                      <td>${money(sumMoney(history.map(({ stub }) => stub.remaining)))}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </>
            ) : null}
          </form>
        ) : (
          <div className="empty">
            <h2>Select a tech or add one</h2>
            <p>The stub prints their address and usual payment method, the same way the old weekly stubs did.</p>
          </div>
        )}
      </div>
    </section>
  );
}
