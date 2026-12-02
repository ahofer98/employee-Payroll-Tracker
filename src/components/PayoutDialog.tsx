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
  onClose,
  onConfirm,
}: {
  tech: Tech;
  kind: "daily" | "week" | "advance";
  rows: PayoutRowInput[];
  preselectId?: string;
  onClose: () => void;
  onConfirm: (result: {
    paidOn: string;
    method: PayMethod;
    confirmation: string;
    entries: { orderId: string; amount: number; kind: PayoutKind }[];
  }) => void;
}) {
  const openRows = useMemo(() => rows.filter((row) => row.remaining > 0.009), [rows]);
  const [paidOn, setPaidOn] = useState(todayIso);
  const [method, setMethod] = useState<PayMethod>(tech.payMethod);
  const [confirmation, setConfirmation] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    openRows.map((row) => ({
      ...row,
      selected: row.orderId === preselectId,
      amount: kind === "advance" ? "" : money(row.remaining),
    })),
  );
  const [error, setError] = useState("");

  useEffect(() => {
    if (method === "cash" && !confirmation) setConfirmation(cashConfirmation(paidOn));
  }, [method, confirmation, paidOn]);

  const selected = drafts.filter((row) => row.selected);
  const allOn = drafts.length > 0 && drafts.every((row) => row.selected);

  function setAll(on: boolean) {
    setDrafts((current) => current.map((row) => ({ ...row, selected: on })));
  }

  function submit() {
    if (!selected.length) {
      setError("Select at least one RO. Anything you leave unchecked stays unpaid.");
      return;
    }
    if (!confirmation.trim()) {
      setError("Enter the confirmation number. Cash can use the generated one.");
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
        kind: kind === "advance" || partial ? "advance" : kind,
      });
    }
    onConfirm({ paidOn, method, confirmation: confirmation.trim(), entries });
  }

  return (
    <div className="modal-back" role="presentation">
      <div className="modal" role="dialog" aria-labelledby="payout-title">
        <header className="modal-head">
          <h2 id="payout-title">
            {kind === "advance" ? "Pay advance" : kind === "daily" ? "Pay this RO" : "Pay out the week"}
          </h2>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <p className="note">
          {kind === "advance"
            ? `${tech.firstName} can take an advance on one RO or several. Type the amount now. The rest stays owed, and the stub shows the advance plus what is still owed. Zelle, Venmo, and PayPal need the confirmation number. Cash fills one in.`
            : `${tech.firstName} can be paid one RO at a time or several at once. A smaller amount is saved as an advance and the rest stays open. One confirmation number is stored on every RO you select.`}
        </p>
        {openRows.length === 0 ? (
          <p>Nothing is left to pay for this week.</p>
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
          </>
        )}
        {error && <p className="error">{error}</p>}
        <footer className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          {openRows.length > 0 && (
            <button type="button" className="primary" onClick={submit}>
              Record payment
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
