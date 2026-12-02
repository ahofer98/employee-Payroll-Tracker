import { useMemo, useState } from "react";
import { payForTech, resolveRates, shopRatesFor, techDisplayName, tripDollars } from "../calc";
import { todayIso } from "../dates";
import { uid } from "../id";
import { money, percentLabel } from "../money";
import { parseRepairOrderText } from "../pdfExtract";
import { parsePdfFile } from "../readPdf";
import { useStore } from "../store";
import { METHOD_LABEL, type JobLine, type Reimbursement, type RepairOrder, type TravelKind } from "../types";

function blankLine(): JobLine {
  return { id: uid(), name: "", billedHours: 0, laborAmount: 0, earnableHours: 0, techId: "" };
}

function blankOrder(): RepairOrder {
  return {
    id: uid(),
    roNumber: "",
    completedOn: todayIso(),
    customerName: "",
    vehicle: "",
    lines: [blankLine()],
    travelKind: "local",
    additionalMiles: 0,
    tripOverride: null,
    travelTechId: "",
    reimbursements: [],
    rateSnapshot: [],
    appliedShop: null,
    sourceText: "",
  };
}

export function OrderScreen({ orderId, onClose }: { orderId?: string; onClose: () => void }) {
  const { data, saveOrder, removeOrder, updatePayout, removePayout } = useStore();
  const existing = data.orders.find((order) => order.id === orderId);
  const [draft, setDraft] = useState<RepairOrder>(existing ?? blankOrder);
  const [overrideText, setOverrideText] = useState(existing?.tripOverride == null ? "" : String(existing.tripOverride));
  const [notice, setNotice] = useState("");
  const [reading, setReading] = useState(false);

  function patch(partial: Partial<RepairOrder>) {
    setDraft((current) => ({ ...current, ...partial }));
  }

  function patchLine(id: string, partial: Partial<JobLine>) {
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line) => (line.id === id ? { ...line, ...partial } : line)),
    }));
  }

  function patchReimbursement(id: string, partial: Partial<Reimbursement>) {
    setDraft((current) => ({
      ...current,
      reimbursements: current.reimbursements.map((item) => (item.id === id ? { ...item, ...partial } : item)),
    }));
  }

  const previewOrder = useMemo<RepairOrder>(
    () => ({ ...draft, tripOverride: overrideText.trim() === "" ? null : Number(overrideText) || 0 }),
    [draft, overrideText],
  );
  const previews = data.techs
    .map((tech) => {
      const pay = payForTech(previewOrder, tech, { settings: data.settings, payouts: data.payouts });
      return pay ? { tech, pay } : null;
    })
    .filter((row): row is NonNullable<typeof row> => row != null);
  const tripTech = data.techs.find((tech) => tech.id === previewOrder.travelTechId);
  const trip = tripTech ? tripDollars(previewOrder, data.settings, tripTech.id) : 0;
  const payments = data.payouts.filter((payout) => payout.orderId === draft.id);

  async function onPdf(file: File) {
    setReading(true);
    setNotice("Reading the PDF…");
    try {
      const { text, parsed } = await parsePdfFile(file);
      if (draft.lines.some((line) => line.name.trim()) && parsed.lines.length) {
        const replace = window.confirm("Replace the current sections with the sections read from this PDF?");
        if (!replace) {
          patch({ sourceText: text });
          setNotice("PDF text kept below. Sections were left as they are.");
          return;
        }
      }
      const fallback = parsed.lines.length ? parsed : parseRepairOrderText(text);
      patch({
        roNumber: fallback.roNumber || draft.roNumber,
        completedOn: fallback.completedOn || draft.completedOn,
        customerName: fallback.customerName || draft.customerName,
        vehicle: fallback.vehicle || draft.vehicle,
        sourceText: text,
        lines: fallback.lines.length
          ? fallback.lines.map((line) => ({
              id: uid(),
              name: line.name,
              billedHours: line.billedHours,
              laborAmount: line.laborAmount,
              earnableHours: line.billedHours,
              techId: "",
            }))
          : draft.lines,
      });
      setNotice(
        fallback.lines.length
          ? `Found RO ${fallback.roNumber || "(no number)"} and ${fallback.lines.length} section${fallback.lines.length === 1 ? "" : "s"}. Assign a tech on each section they completed, and check the labor dollars.`
          : "No sections were detected. Use the text below and enter the job groups by hand.",
      );
    } catch {
      setNotice("That PDF could not be read. Enter the repair order by hand.");
    } finally {
      setReading(false);
    }
  }

  function save() {
    if (!draft.roNumber.trim() || (!draft.completedOn && !draft.historyWeek)) {
      setNotice("RO number and completed date are required.");
      return;
    }
    const lines = draft.lines
      .map((line) => ({ ...line, name: line.name.trim() }))
      .filter((line) => line.name || line.billedHours || line.laborAmount);
    if (!lines.some((line) => line.techId && (line.name || line.laborAmount || line.billedHours))) {
      setNotice("Assign a tech on each section they completed. Sections with no tech are not paid.");
      return;
    }
    const duplicate = data.orders.find(
      (order) => order.id !== draft.id && order.roNumber.trim().toLowerCase() === draft.roNumber.trim().toLowerCase(),
    );
    if (duplicate && !window.confirm(`RO ${draft.roNumber.trim()} is already on file. Save this one too?`)) return;
    const override = overrideText.trim() === "" ? null : Number(overrideText);
    saveOrder({
      ...draft,
      roNumber: draft.roNumber.trim(),
      customerName: draft.customerName.trim(),
      vehicle: draft.vehicle.trim(),
      lines,
      additionalMiles: Number(draft.additionalMiles) || 0,
      tripOverride: override != null && Number.isFinite(override) ? override : null,
      reimbursements: draft.reimbursements
        .map((item) => ({ ...item, label: item.label.trim() }))
        .filter((item) => item.label && item.amount),
    });
    onClose();
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>{existing ? `RO ${existing.roNumber}` : "New repair order"}</h1>
          <p>Upload the AllData PDF, then keep only the pay that belongs on this ticket.</p>
        </div>
        <button type="button" className="ghost" onClick={onClose}>
          Back to week
        </button>
      </div>
      <div className="card form">
        <label className="file-button wide">
          {reading ? "Reading PDF…" : "Upload RO PDF"}
          <input
            type="file"
            accept="application/pdf"
            disabled={reading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onPdf(file);
              event.target.value = "";
            }}
          />
        </label>
        {notice ? <p className="note">{notice}</p> : null}
        <div className="form-grid">
          <label>
            RO number
            <input value={draft.roNumber} onChange={(event) => patch({ roNumber: event.target.value })} />
          </label>
          <label>
            Completed
            <input type="date" value={draft.completedOn} onChange={(event) => patch({ completedOn: event.target.value })} />
          </label>
          <label>
            Customer
            <input value={draft.customerName} onChange={(event) => patch({ customerName: event.target.value })} />
          </label>
          <label>
            Vehicle
            <input value={draft.vehicle} onChange={(event) => patch({ vehicle: event.target.value })} />
          </label>
        </div>
        <h3>Job groups</h3>
        <p className="muted">Commission uses the labor dollars on that section only, for the tech selected on the row.</p>
        <div className="lines">
          {draft.lines.map((line) => {
            const tech = data.techs.find((item) => item.id === line.techId);
            const rates = tech ? resolveRates(previewOrder, tech) : null;
            const commission = rates ? line.laborAmount * rates.commissionRate : 0;
            return (
              <div key={line.id} className="line">
                <label>
                  Section
                  <input value={line.name} onChange={(event) => patchLine(line.id, { name: event.target.value })} />
                </label>
                <label>
                  Billed hours
                  <input
                    inputMode="decimal"
                    value={String(line.billedHours)}
                    onChange={(event) => patchLine(line.id, { billedHours: Number(event.target.value) || 0 })}
                  />
                </label>
                <label>
                  Labor $
                  <input
                    inputMode="decimal"
                    value={String(line.laborAmount)}
                    onChange={(event) => patchLine(line.id, { laborAmount: Number(event.target.value) || 0 })}
                  />
                </label>
                <label>
                  Earnable hours
                  <input
                    inputMode="decimal"
                    value={String(line.earnableHours)}
                    onChange={(event) => patchLine(line.id, { earnableHours: Number(event.target.value) || 0 })}
                  />
                </label>
                <label>
                  Tech
                  <select value={line.techId} onChange={(event) => patchLine(line.id, { techId: event.target.value })}>
                    <option value="">Unassigned</option>
                    {data.techs.map((item) => (
                      <option key={item.id} value={item.id}>
                        {techDisplayName(item)}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="mini">
                  {rates ? `${percentLabel(rates.commissionRate)} → $${money(commission)}` : "No commission until a tech is chosen"}
                </p>
                <button
                  type="button"
                  className="ghost danger"
                  onClick={() => patch({ lines: draft.lines.filter((item) => item.id !== line.id) })}
                >
                  Remove
                </button>
              </div>
            );
          })}
        </div>
        <button type="button" className="ghost" onClick={() => patch({ lines: [...draft.lines, blankLine()] })}>
          Add section
        </button>
        <h3>Travel</h3>
        <div className="form-grid">
          <label>
            Tech who gets trip pay
            <select value={draft.travelTechId} onChange={(event) => patch({ travelTechId: event.target.value })}>
              <option value="">Only tech on the RO</option>
              {data.techs.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {techDisplayName(tech)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Trip
            <select value={draft.travelKind} onChange={(event) => patch({ travelKind: event.target.value as TravelKind })}>
              <option value="local">Local ${money(shopRatesFor(previewOrder, data.settings).localTrip)}</option>
              <option value="extended">Extended ${money(shopRatesFor(previewOrder, data.settings).extendedTrip)}</option>
            </select>
          </label>
          <label>
            Additional miles
            <input
              inputMode="decimal"
              value={String(draft.additionalMiles)}
              onChange={(event) => patch({ additionalMiles: Number(event.target.value) || 0 })}
            />
          </label>
          <label>
            Trip override
            <input
              inputMode="decimal"
              placeholder="Leave blank to calculate"
              value={overrideText}
              onChange={(event) => setOverrideText(event.target.value)}
            />
          </label>
        </div>
        <p className="note">
          {overrideText.trim()
            ? `Using override $${money(Number(overrideText) || 0)} instead of the shop trip formula.`
            : `Trip preview $${money(
                trip ||
                  (previewOrder.travelKind === "extended"
                    ? shopRatesFor(previewOrder, data.settings).extendedTrip
                    : shopRatesFor(previewOrder, data.settings).localTrip) +
                  previewOrder.additionalMiles * shopRatesFor(previewOrder, data.settings).mileageRate,
              )}. Extra miles start at 0.`}
          {draft.appliedShop
            ? " This RO keeps the shop and tech rates from when it was added."
            : " Saving locks the current shop and tech rates onto this RO."}
        </p>
        <h3>Reimbursements</h3>
        {draft.reimbursements.map((item) => (
          <div key={item.id} className="form-grid">
            <label>
              Description
              <input value={item.label} onChange={(event) => patchReimbursement(item.id, { label: event.target.value })} />
            </label>
            <label>
              Amount
              <input
                inputMode="decimal"
                value={String(item.amount)}
                onChange={(event) => patchReimbursement(item.id, { amount: Number(event.target.value) || 0 })}
              />
            </label>
            <label>
              Tech
              <select value={item.techId} onChange={(event) => patchReimbursement(item.id, { techId: event.target.value })}>
                <option value="">Choose</option>
                {data.techs.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {techDisplayName(tech)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="ghost danger"
              onClick={() => patch({ reimbursements: draft.reimbursements.filter((row) => row.id !== item.id) })}
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          className="ghost"
          onClick={() =>
            patch({
              reimbursements: [...draft.reimbursements, { id: uid(), techId: draft.travelTechId, label: "", amount: 0 }],
            })
          }
        >
          Add reimbursement
        </button>
        <h3>Pay check</h3>
        {previews.length === 0 ? (
          <p className="muted">Assign a tech to see flat rate, commission, trip, and the RO total.</p>
        ) : (
          <ul className="preview">
            {previews.map(({ tech, pay }) => (
              <li key={tech.id}>
                <strong>
                  {techDisplayName(tech)} {tech.initials}
                </strong>
                <span>
                  {pay.componentsKnown
                    ? `${pay.hours.toFixed(2)} hrs · flat $${money(pay.flat)} · commission $${money(pay.commission)} · trip $${money(pay.trip)} · misc $${money(pay.misc)} · total $${money(pay.total)}`
                    : `Historical total $${money(pay.total)}. Hours, completed date, and the flat, commission, and trip split are still open.`}
                </span>
              </li>
            ))}
          </ul>
        )}
        {payments.length > 0 ? (
          <>
            <h3>Payments already recorded</h3>
            <ul className="pay-list">
              {payments.map((payout) => (
                <li key={payout.id}>
                  <span>
                    {payout.paidOn} {METHOD_LABEL[payout.method]} ${money(payout.amount)} ({payout.kind})
                  </span>
                  <label className="amount">
                    Confirmation
                    <input
                      value={payout.confirmation}
                      onChange={(event) => updatePayout(payout.id, event.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="ghost danger"
                    onClick={() => {
                      if (window.confirm("Remove this payment from the RO?")) removePayout(payout.id);
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {draft.sourceText ? (
          <details>
            <summary>Text read from the PDF</summary>
            <pre className="source">{draft.sourceText}</pre>
          </details>
        ) : null}
        <div className="row-actions">
          <button type="button" className="primary" onClick={save}>
            Save RO
          </button>
          {existing ? (
            <button
              type="button"
              className="ghost danger"
              onClick={() => {
                const message = removeOrder(draft.id);
                if (message) setNotice(message);
                else onClose();
              }}
            >
              Delete RO
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
