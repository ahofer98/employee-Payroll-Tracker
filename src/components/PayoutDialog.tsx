import { useEffect, useMemo, useState } from "react";
import { cashConfirmation } from "../calc";
import { todayIso } from "../dates";
import { money } from "../money";
import { PAY_METHODS, type PayMethod, type PayoutKind, type Tech } from "../types";

export type PayoutRowInput = {
  orderId: string;
  roNumber: string;
  customerName: string;
  remaining: number;
};

type Draft = PayoutRowInput & { selected: boolean; amount: string };

export function PayoutDialog({
  tech,
  kind,
  rows,
  preselectId,
  deduction,
  day,
  onClose,
  onConfirm,
}: {
  tech: Tech;
  kind: "daily" | "week" | "advance";
  rows: PayoutRowInput[];
  preselectId?: string;
  deduction: number;
  day?: string;
  onClose: () => void;
  onConfirm: (result: {
    paidOn: string;
    method: PayMethod;
    confirmation: string;
    entries: { orderId: string; amount: number; kind: PayoutKind }[];
    deduct: number;
  }) => void;
}) {
  const openRows = useMemo(() => rows.filter((row) => row.remaining > 0.009), [rows]);
  const [paidOn, setPaidOn] = useState(day || todayIso);
  const [method, setMethod] = useState<PayMethod>(tech.payMethod);
  const [confirmation, setConfirmation] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    openRows.map((row) => ({
      ...row,
      selected: preselectId ? row.orderId === preselectId : true,
      amount: money(row.remaining),
    })),
  );
  const [advanceAmount, setAdvanceAmount] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (method === "cash" && !confirmation) setConfirmation(cashConfirmation(paidOn));
  }, [method, confirmation, paidOn]);

  const selected = drafts.filter((row) => row.selected);
  const allOn = drafts.length > 0 && drafts.every((row) => row.selected);
  const selectedTotal = selected.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const deduct = kind === "advance" ? 0 : Math.min(deduction, Math.max(0, selectedTotal));
  const check = Math.max(0, Math.round((selectedTotal - deduct) * 100) / 100);

  function setAll(on: boolean) {
    setDrafts((current) => current.map((row) => ({ ...row, selected: on })));
  }

  function submit() {
    if (!confirmation.trim()) {
      setError("Enter the confirmation number. Cash can use the generated one.");
      return;
    }
    if (kind === "advance") {
      const amount = Number(advanceAmount);
      if (!Number.isFinite(amount) || amount <= 0) {
        setError("Enter the advance amount.");
        return;
      }
      onConfirm({
        paidOn,
        method,
        confirmation: confirmation.trim(),
        entries: [{ orderId: "", amount, kind: "advance" }],
        deduct: 0,
      });
      return;
    }
    if (!selected.length) {
      setError("Select at least one RO. Anything you leave unchecked stays unpaid.");
      return;
    }
    const entries: { orderId: string; amount: number; kind: PayoutKind }[] = [];
    for (const row of selected) {
      const amount = Number(row.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        setError(`Enter a payment amount for RO ${row.roNumber}.`);
        return;
      }
      if (amount - row.remaining > 0.009) {
        setError(`RO ${row.roNumber} only has $${money(row.remaining)} left.`);
        return;
      }
      const partial = amount + 0.009 < row.remaining;
      entries.push({
        orderId: row.orderId,
        amount,
        kind: partial ? "advance" : kind,
      });
    }
    onConfirm({ paidOn, method, confirmation: confirmation.trim(), entries, deduct });
  }

  return (
    <div className="modal-back" role="presentation">
      <div className="modal" role="dialog" aria-labelledby="payout-title">
        <header className="modal-head">
          <h2 id="payout-title">
            {kind === "advance" ? "Pay advance" : kind === "daily" ? "Pay this day" : "Pay out the week"}
          </h2>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <p className="note">
          {kind === "advance"
            ? day
              ? `This advance is tracked on ${day} and deducted from ${tech.firstName}'s pay for that day.`
              : `This advance is tracked on ${tech.firstName}'s weekly pay and deducted from the week check.`
            : deduct > 0
              ? `Open advances of $${money(deduct)} come off this check. Send $${money(check)}. The repair orders are still closed for the full amount because the advance was already paid.`
              : `${tech.firstName} can be paid for the selected repair orders together. One confirmation number is stored on every RO you select.`}
        </p>
        {kind === "advance" ? (
          <label>
            Advance amount
            <input inputMode="decimal" value={advanceAmount} onChange={(event) => setAdvanceAmount(event.target.value)} />
          </label>
        ) : openRows.length === 0 ? (
          <p>Nothing is left to pay.</p>
        ) : (
          <>
            <div className="row-actions">
              <button type="button" className="ghost" onClick={() => setAll(!allOn)}>
                {allOn ? "Clear all" : "Select all"}
              </button>
            </div>
            <ul className="pay-list">
              {drafts.map((row) => (
                <li key={row.orderId}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      onChange={(event) =>
                        setDrafts((current) =>
                          current.map((item) =>
                            item.orderId === row.orderId ? { ...item, selected: event.target.checked } : item,
                          ),
                        )
                      }
                    />
                    <span>
                      <strong>#{row.roNumber}</strong> {row.customerName}
                      <small>Left ${money(row.remaining)}</small>
                    </span>
                  </label>
                  <label className="amount">
                    Pay
                    <input
                      inputMode="decimal"
                      value={row.amount}
                      onChange={(event) =>
                        setDrafts((current) =>
                          current.map((item) =>
                            item.orderId === row.orderId ? { ...item, amount: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
        {kind === "advance" || openRows.length > 0 ? (
          <div className="form-grid">
            <label>
              Paid on
              <input type="date" value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
            </label>
            <label>
              Method
              <select
                value={method}
                onChange={(event) => {
                  const next = event.target.value as PayMethod;
                  setMethod(next);
                  if (next === "cash") setConfirmation(cashConfirmation(paidOn));
                  else setConfirmation("");
                }}
              >
                {PAY_METHODS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="span-2">
              Confirmation number
              <input
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                placeholder={method === "cash" ? "Generated for cash" : "From Zelle, Venmo, or PayPal"}
              />
            </label>
          </div>
        ) : null}
        {error && <p className="error">{error}</p>}
        <footer className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          {kind === "advance" || openRows.length > 0 ? (
            <button type="button" className="primary" onClick={submit}>
              {kind === "advance" ? "Record advance" : `Record check $${money(check)}`}
            </button>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
